import { getTableSessionSecret } from "./supabase.ts";
import { createAdminClient } from "./supabase.ts";
import { jsonResponse, RequestError } from "./cors.ts";
import { verifyTableSessionToken } from "./table-session.ts";

const DEFAULT_MAX_BODY_BYTES = 64 * 1024;

export async function readJson<T>(
  request: Request,
  maxBytes = DEFAULT_MAX_BODY_BYTES,
): Promise<T> {
  const tooLarge = new RequestError(413, "body_too_large", "Request body too large.");
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > maxBytes) throw tooLarge;

  const body = await request.text();
  if (new TextEncoder().encode(body).byteLength > maxBytes) throw tooLarge;

  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw new RequestError(400, "invalid_json", "Request body must be JSON.");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new RequestError(400, "invalid_json", "Request body must be a JSON object.");
  }

  return parsed as T;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

export async function requireTableSession(
  sessionToken: string | undefined,
) {
  if (!sessionToken || typeof sessionToken !== "string") {
    return {
      error: jsonResponse(
        { error: "Missing tableSessionToken." },
        { status: 401 },
      ),
      payload: null,
      tableUuid: null,
    };
  }

  const verification = await verifyTableSessionToken(
    sessionToken,
    getTableSessionSecret(),
  );

  if (!verification.valid || !verification.payload) {
    return {
      error: jsonResponse({ error: verification.reason }, { status: 401 }),
      payload: null,
      tableUuid: null,
    };
  }

  const { data: clubSession, error: sessionError } = await createAdminClient()
    .from("club_sessions")
    .select("session_version, is_active")
    .eq("id", true)
    .single();

  if (
    sessionError ||
    !clubSession?.is_active ||
    Number(clubSession.session_version) !== verification.payload.sessionVersion
  ) {
    return {
      error: jsonResponse(
        { error: "Guest session is no longer active." },
        { status: 401 },
      ),
      payload: null,
      tableUuid: null,
    };
  }

  return {
    error: null,
    payload: verification.payload,
    tableUuid: verification.payload.tableUuid,
  };
}
