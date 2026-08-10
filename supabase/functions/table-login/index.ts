import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { readJson } from "../_shared/request.ts";
import {
  createAdminClient,
  getTableSessionSecret,
} from "../_shared/supabase.ts";
import { createTableSessionToken } from "../_shared/table-session.ts";

type TableLoginRequest = {
  pin?: string;
  tableUuid?: string;
};

Deno.serve(async (request) => {
  const optionsResponse = handleOptions(request);
  if (optionsResponse) return optionsResponse;

  try {
    const { tableUuid, pin } = await readJson<TableLoginRequest>(request);

    if (!tableUuid || !pin) {
      return jsonResponse(
        { error: "Missing tableUuid or pin." },
        { status: 400 },
      );
    }

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("Table")
      .select("idTable, pin, waiterCall")
      .eq("uuid", tableUuid)
      .single();

    if (error || !data) {
      return jsonResponse({ error: "Table not found." }, { status: 404 });
    }

    if (String(data.pin).trim() !== String(pin).trim()) {
      return jsonResponse({ error: "Invalid PIN." }, { status: 401 });
    }

    const tableSessionToken = await createTableSessionToken(
      tableUuid,
      getTableSessionSecret(),
    );

    return jsonResponse({
      table: {
        idTable: data.idTable,
        waiterCall: Boolean(data.waiterCall),
      },
      tableSessionToken,
    });
  } catch (error) {
    return jsonResponse(
      { error: error instanceof Error ? error.message : "Unexpected error." },
      { status: 500 },
    );
  }
});
