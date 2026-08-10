import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import {
  readJson,
  requireTableSession,
} from "../_shared/request.ts";
import { createAdminClient } from "../_shared/supabase.ts";

type UpdateProfileRequest = {
  description?: string;
  tableSessionToken?: string;
  tableUuid?: string;
  username?: string;
};

Deno.serve(async (request) => {
  const optionsResponse = handleOptions(request);
  if (optionsResponse) return optionsResponse;

  try {
    const {
      description,
      tableUuid,
      tableSessionToken,
      username,
    } = await readJson<UpdateProfileRequest>(request);
    const session = await requireTableSession(tableUuid ?? "", tableSessionToken);
    if (session.error) return session.error;

    const updates: Record<string, string> = {};

    if (typeof username === "string") {
      updates.username = username.trim().slice(0, 40);
    }

    if (typeof description === "string") {
      updates.description = description.trim().slice(0, 180);
    }

    if (!Object.keys(updates).length) {
      return jsonResponse({ error: "No profile changes provided." }, { status: 400 });
    }

    const supabase = createAdminClient();
    const { data: table, error: tableError } = await supabase
      .from("Table")
      .select("idTable")
      .eq("uuid", tableUuid)
      .single();

    if (tableError || !table) {
      return jsonResponse({ error: "Table not found." }, { status: 404 });
    }

    const { error: updateError } = await supabase
      .from("Table")
      .update(updates)
      .eq("idTable", table.idTable);

    if (updateError) {
      return jsonResponse({ error: updateError.message }, { status: 500 });
    }

    return jsonResponse({ success: true });
  } catch (error) {
    return jsonResponse(
      { error: error instanceof Error ? error.message : "Unexpected error." },
      { status: 500 },
    );
  }
});
