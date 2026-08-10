import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import {
  readJson,
  requireTableSession,
} from "../_shared/request.ts";
import { createAdminClient } from "../_shared/supabase.ts";

type OrderHistoryRequest = {
  tableSessionToken?: string;
  tableUuid?: string;
};

Deno.serve(async (request) => {
  const optionsResponse = handleOptions(request);
  if (optionsResponse) return optionsResponse;

  try {
    const { tableUuid, tableSessionToken } = await readJson<OrderHistoryRequest>(
      request,
    );
    const session = await requireTableSession(tableUuid ?? "", tableSessionToken);
    if (session.error) return session.error;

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
      .select("*, Item (*, Product (*))")
      .eq("idTable", table.idTable)
      .order("orderTime", { ascending: false });

    if (error) {
      return jsonResponse({ error: error.message }, { status: 500 });
    }

    return jsonResponse({ orders: data ?? [] });
  } catch (error) {
    return jsonResponse(
      { error: error instanceof Error ? error.message : "Unexpected error." },
      { status: 500 },
    );
  }
});
