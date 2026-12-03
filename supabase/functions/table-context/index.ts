import { handleOptions, internalErrorResponse, jsonResponse } from "../_shared/cors.ts";
import { isUuid, readJson } from "../_shared/request.ts";
import { enforceTableRateLimit } from "../_shared/rate-limit.ts";
import { createAdminClient, getTableSessionSecret } from "../_shared/supabase.ts";
import { verifyTableSessionToken } from "../_shared/table-session.ts";

type TableContextRequest = {
  tableSessionToken?: string;
  tableUuid?: string;
};

Deno.serve(async (request) => {
  const optionsResponse = handleOptions(request);
  if (optionsResponse) return optionsResponse;

  try {
    const { tableSessionToken, tableUuid } = await readJson<TableContextRequest>(request);

    if (!tableUuid) {
      return jsonResponse({ error: "Missing tableUuid." }, { status: 400 });
    }
    if (!isUuid(tableUuid)) {
      return jsonResponse({ error: "Invalid tableUuid." }, { status: 400 });
    }

    const rateLimitError = await enforceTableRateLimit({
      action: "table_context",
      limit: 60,
      tableUuid,
      windowSeconds: 60,
    });
    if (rateLimitError) return rateLimitError;

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("Table")
      .select("idTable, waiterCall")
      .eq("uuid", tableUuid)
      .single();

    if (error || !data) {
      return jsonResponse({ error: "Table not found." }, { status: 404 });
    }

    let sessionValid = false;
    if (typeof tableSessionToken === "string" && tableSessionToken) {
      const verification = await verifyTableSessionToken(
        tableSessionToken,
        getTableSessionSecret(),
      );
      const { data: clubSession } = await createAdminClient()
        .from("club_sessions")
        .select("session_version, is_active")
        .eq("id", true)
        .single();

      sessionValid = Boolean(
        verification.valid &&
        verification.payload &&
        verification.payload.tableUuid === tableUuid &&
        clubSession?.is_active &&
        Number(clubSession.session_version) === verification.payload.sessionVersion,
      );
    }

    return jsonResponse({
      sessionValid,
      table: {
        idTable: data.idTable,
        waiterCall: Boolean(data.waiterCall),
      },
    });
  } catch (error) {
    return internalErrorResponse(error);
  }
});
