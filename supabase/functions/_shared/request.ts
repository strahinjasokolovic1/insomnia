import { getTableSessionSecret } from "./supabase.ts";
import { createAdminClient } from "./supabase.ts";
import { jsonResponse } from "./cors.ts";
import { verifyTableSessionToken } from "./table-session.ts";

export async function readJson<T>(request: Request): Promise<T> {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 1_000_000) {
    throw new Error("Request body too large.");
  }

  const body = await request.text();
  if (new TextEncoder().encode(body).byteLength > 1_000_000) {
    throw new Error("Request body too large.");
  }

  return JSON.parse(body) as T;
}

export async function requireTableSession(
  sessionToken: string | undefined,
) {
  if (!sessionToken) {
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
