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

const MAX_ATTEMPTS = 10;
const MAX_ATTEMPTS_PER_TABLE = 30;
const WINDOW_SECONDS = 300; // 5 minutes

async function sha256(input: string) {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
}

async function getSourceKey(request: Request) {
  const forwardedFor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = request.headers.get("x-real-ip")?.trim();
  const connectingIp = request.headers.get("cf-connecting-ip")?.trim();
  const userAgent = request.headers.get("user-agent")?.trim() ?? "unknown";
  const ip = forwardedFor || realIp || connectingIp || "unknown";

  return await sha256(`${ip}|${userAgent}`);
}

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
    const now = new Date();
    const windowStart = new Date(now.getTime() - WINDOW_SECONDS * 1000).toISOString();
    const sourceKey = await getSourceKey(request);

    const [
      { count: failedAttemptsFromSource },
      { count: failedAttemptsForTable },
    ] = await Promise.all([
      supabase
        .from("login_attempts")
        .select("*", { count: "exact", head: true })
        .eq("table_uuid", tableUuid)
        .eq("source_key", sourceKey)
        .eq("succeeded", false)
        .gte("attempted_at", windowStart),
      supabase
        .from("login_attempts")
        .select("*", { count: "exact", head: true })
        .eq("table_uuid", tableUuid)
        .eq("succeeded", false)
        .gte("attempted_at", windowStart),
    ]);

    if ((failedAttemptsFromSource ?? 0) >= MAX_ATTEMPTS) {
      return jsonResponse(
        { error: "Too many failed attempts. Try again in 5 minutes." },
        { status: 429 },
      );
    }

    if ((failedAttemptsForTable ?? 0) >= MAX_ATTEMPTS_PER_TABLE) {
      return jsonResponse(
        { error: "This table is temporarily rate limited. Try again in 5 minutes." },
        { status: 429 },
      );
    }

    const { data, error } = await supabase
      .from("Table")
      .select("idTable, pin, waiterCall")
      .eq("uuid", tableUuid)
      .single();

    if (error || !data) {
      return jsonResponse({ error: "Table not found." }, { status: 404 });
    }

    const pinValid = String(data.pin).trim() === String(pin).trim();

    // Record the attempt
    await supabase.from("login_attempts").insert({
      table_uuid: tableUuid,
      source_key: sourceKey,
      succeeded: pinValid,
      attempted_at: now.toISOString(),
    });

    if (!pinValid) {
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
