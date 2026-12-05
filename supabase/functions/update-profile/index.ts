import { handleOptions, internalErrorResponse, jsonResponse } from "../_shared/cors.ts";
import {
  readJson,
  requireTableSession,
} from "../_shared/request.ts";
import { enforceTableRateLimit } from "../_shared/rate-limit.ts";
import { createAdminClient } from "../_shared/supabase.ts";
import { isMoodKey } from "../_shared/social.ts";

const MAX_USERNAME_LENGTH = 20;
const MAX_DESCRIPTION_LENGTH = 180;

type UpdateProfileRequest = {
  description?: string;
  mood?: string | null;
  tableSessionToken?: string;
  username?: string;
};

Deno.serve(async (request) => {
  const optionsResponse = handleOptions(request);
  if (optionsResponse) return optionsResponse;

  try {
    const {
      description,
      mood,
      tableSessionToken,
      username,
    } = await readJson<UpdateProfileRequest>(request);
    const session = await requireTableSession(tableSessionToken);
    if (session.error) return session.error;
    const tableUuid = session.tableUuid!;

    const updates: Record<string, string | null> = {};

    if (typeof username === "string") {
      updates.username = username.trim().slice(0, MAX_USERNAME_LENGTH) || null;
    }

    if (typeof description === "string") {
      updates.description = description.trim().slice(0, MAX_DESCRIPTION_LENGTH) || null;
    }

    if (mood === null || mood === "") {
      updates.mood = null;
    } else if (mood !== undefined) {
      if (!isMoodKey(mood)) {
        return jsonResponse({ error: "Unknown mood.", code: "invalid_mood" }, { status: 400 });
      }
      updates.mood = mood;
    }

    if (!Object.keys(updates).length) {
      return jsonResponse({ error: "No profile changes provided." }, { status: 400 });
    }

    const rateLimitError = await enforceTableRateLimit({
      action: "update_profile",
      limit: 10,
      tableUuid,
      windowSeconds: 300,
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

    const { error: updateError } = await supabase
      .from("Table")
      .update(updates)
      .eq("idTable", table.idTable);

    if (updateError) {
      if (updateError.code === "23505") {
        return jsonResponse(
          { error: "This name is already taken.", code: "username_taken" },
          { status: 409 },
        );
      }
      if (updateError.code === "23514") {
        return jsonResponse(
          { error: "Name is too long.", code: "username_too_long" },
          { status: 400 },
        );
      }
      return internalErrorResponse();
    }

    return jsonResponse({
      success: true,
      username: updates.username ?? undefined,
      description: updates.description ?? undefined,
      mood: "mood" in updates ? updates.mood : undefined,
    });
  } catch (error) {
    return internalErrorResponse(error);
  }
});
