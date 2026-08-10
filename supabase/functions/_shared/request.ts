import { getTableSessionSecret } from "./supabase.ts";
import { jsonResponse } from "./cors.ts";
import { verifyTableSessionToken } from "./table-session.ts";

export async function readJson<T>(request: Request): Promise<T> {
  return await request.json() as T;
}

export async function requireTableSession(
  tableUuid: string,
  sessionToken: string | undefined,
) {
  if (!tableUuid || !sessionToken) {
    return {
      error: jsonResponse(
        { error: "Missing tableUuid or tableSessionToken." },
        { status: 401 },
      ),
      payload: null,
    };
  }

  const verification = await verifyTableSessionToken(
    sessionToken,
    tableUuid,
    getTableSessionSecret(),
  );

  if (!verification.valid) {
    return {
      error: jsonResponse({ error: verification.reason }, { status: 401 }),
      payload: null,
    };
  }

  return { error: null, payload: verification.payload };
}
