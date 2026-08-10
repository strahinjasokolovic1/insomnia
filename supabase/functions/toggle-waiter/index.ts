import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import {
  readJson,
  requireTableSession,
} from "../_shared/request.ts";
import { createAdminClient } from "../_shared/supabase.ts";

type ToggleWaiterRequest = {
  tableSessionToken?: string;
  tableUuid?: string;
};

Deno.serve(async (request) => {
  const optionsResponse = handleOptions(request);
  if (optionsResponse) return optionsResponse;

  try {
    const { tableUuid, tableSessionToken } = await readJson<ToggleWaiterRequest>(
      request,
    );
    const session = await requireTableSession(tableUuid ?? "", tableSessionToken);
    if (session.error) return session.error;

    const supabase = createAdminClient();
    const { data: table, error: tableError } = await supabase
      .from("Table")
      .select("idTable, waiterCall")
      .eq("uuid", tableUuid)
      .single();

    if (tableError || !table) {
      return jsonResponse({ error: "Table not found." }, { status: 404 });
    }

    const nextStatus = !Boolean(table.waiterCall);
    const { error: updateError } = await supabase
      .from("Table")
      .update({ waiterCall: nextStatus })
      .eq("idTable", table.idTable);

    if (updateError) {
      return jsonResponse({ error: updateError.message }, { status: 500 });
    }

    return jsonResponse({ waiterCall: nextStatus });
  } catch (error) {
    return jsonResponse(
      { error: error instanceof Error ? error.message : "Unexpected error." },
      { status: 500 },
    );
  }
});
