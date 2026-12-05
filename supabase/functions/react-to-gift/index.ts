import { handleOptions, internalErrorResponse, jsonResponse } from "../_shared/cors.ts";
import { readJson, requireTableSession } from "../_shared/request.ts";
import { enforceTableRateLimit } from "../_shared/rate-limit.ts";
import { createAdminClient } from "../_shared/supabase.ts";
import { isReactionKey } from "../_shared/social.ts";

type ReactRequest = {
  idOrder?: number | string;
  reaction?: string;
  tableSessionToken?: string;
};

// The recipient of a gift answers it with one emoji. The sender learns about
// it through the gifts:<uuid> broadcast and the next leaderboard-data read.
Deno.serve(async (request) => {
  const optionsResponse = handleOptions(request);
  if (optionsResponse) return optionsResponse;

  try {
    const { idOrder, reaction, tableSessionToken } = await readJson<ReactRequest>(request);
    const session = await requireTableSession(tableSessionToken);
    if (session.error) return session.error;
    const tableUuid = session.tableUuid!;

    const orderId = Number(idOrder);
    if (!Number.isSafeInteger(orderId) || orderId <= 0) {
      return jsonResponse({ error: "Invalid gift." }, { status: 400 });
    }
    if (!isReactionKey(reaction)) {
      return jsonResponse({ error: "Unknown reaction.", code: "invalid_reaction" }, { status: 400 });
    }

    const rateLimitError = await enforceTableRateLimit({
      action: "react_to_gift",
      limit: 20,
      tableUuid,
      windowSeconds: 60,
    });
    if (rateLimitError) return rateLimitError;

    const supabase = createAdminClient();
    const { data: table, error: tableError } = await supabase
      .from("Table")
      .select("idTable")
      .eq("uuid", tableUuid)
      .single();

    if (tableError || !table) {
      return jsonResponse({ error: "Table not found." }, { status: 404 });
    }

    // Only a gift this table received tonight can be answered.
    const { data: updated, error: updateError } = await supabase
      .from("Orders")
      .update({ giftReaction: reaction, giftReactionAt: new Date().toISOString() })
      .eq("idOrder", orderId)
      .eq("orderKind", "gift")
      .eq("recipientTableId", table.idTable)
      .eq("session_version", session.payload!.sessionVersion)
      .select("idOrder, giftReaction")
      .maybeSingle();

    if (updateError) return internalErrorResponse();
    if (!updated) {
      return jsonResponse({ error: "Gift not found." }, { status: 404 });
    }

    return jsonResponse({ idOrder: updated.idOrder, reaction: updated.giftReaction });
  } catch (error) {
    return internalErrorResponse(error);
  }
});
