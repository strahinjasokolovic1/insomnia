import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { readJson } from "../_shared/request.ts";
import { createAdminClient } from "../_shared/supabase.ts";

type TableContextRequest = {
  tableUuid?: string;
};

Deno.serve(async (request) => {
  const optionsResponse = handleOptions(request);
  if (optionsResponse) return optionsResponse;

  try {
    const { tableUuid } = await readJson<TableContextRequest>(request);

    if (!tableUuid) {
      return jsonResponse({ error: "Missing tableUuid." }, { status: 400 });
    }

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("Table")
      .select("idTable, waiterCall")
      .eq("uuid", tableUuid)
      .single();

    if (error || !data) {
      return jsonResponse({ error: "Table not found." }, { status: 404 });
    }

    return jsonResponse({
      table: {
        idTable: data.idTable,
        waiterCall: Boolean(data.waiterCall),
      },
    });
  } catch (error) {
    return jsonResponse(
      { error: error instanceof Error ? error.message : "Unexpected error." },
      { status: 500 },
    );
  }
});
