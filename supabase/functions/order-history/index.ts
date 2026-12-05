import { handleOptions, internalErrorResponse, jsonResponse } from "../_shared/cors.ts";
import {
  readJson,
  requireTableSession,
} from "../_shared/request.ts";
import { enforceTableRateLimit } from "../_shared/rate-limit.ts";
import { createAdminClient } from "../_shared/supabase.ts";

type OrderHistoryRequest = {
  tableSessionToken?: string;
};

Deno.serve(async (request) => {
  const optionsResponse = handleOptions(request);
  if (optionsResponse) return optionsResponse;

  try {
    const { tableSessionToken } = await readJson<OrderHistoryRequest>(request);
    const session = await requireTableSession(tableSessionToken);
    if (session.error) return session.error;
    const tableUuid = session.tableUuid!;
    const rateLimitError = await enforceTableRateLimit({
      action: "order_history",
      limit: 30,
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

    const { data, error } = await supabase
      .from("Orders")
      .select(
        "idOrder, orderKind, orderTime, recipientTableId, specialRequests, giftReaction, status, Item (idItem, idProduct, quantity, Product (idProduct, productName, price))",
      )
      .eq("idTable", table.idTable)
      .eq("session_version", session.payload!.sessionVersion)
      .order("orderTime", { ascending: false })
      .limit(100);

    if (error) {
      return internalErrorResponse();
    }

    return jsonResponse({ orders: data ?? [] });
  } catch (error) {
    return internalErrorResponse(error);
  }
});
