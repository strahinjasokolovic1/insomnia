import { getTableSessionSecret } from "./supabase.ts";
import { jsonResponse } from "./cors.ts";
import { verifyTableSessionToken } from "./table-session.ts";

export async function readJson<T>(request: Request): Promise<T> {
  return await request.json() as T;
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

  return { error: null, payload: verification.payload, tableUuid: verification.payload.tableUuid };
}
