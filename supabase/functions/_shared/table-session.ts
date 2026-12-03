const encoder = new TextEncoder();

type TableSessionPayload = {
  exp: number;
  sessionVersion: number;
  tableUuid: string;
};

function base64UrlEncode(input: Uint8Array): string {
  const raw = String.fromCharCode(...input);

  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/").padEnd(
    input.length + ((4 - (input.length % 4)) % 4),
    "=",
  );
  const raw = atob(padded);
  const bytes = new Uint8Array(raw.length);

  for (let index = 0; index < raw.length; index += 1) {
    bytes[index] = raw.charCodeAt(index);
  }

  return bytes;
}

async function importSigningKey(secret: string) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function createTableSessionToken(
  tableUuid: string,
  secret: string,
  sessionVersion: number,
  ttlSeconds = 60 * 60 * 12,
) {
  const payload: TableSessionPayload = {
    tableUuid,
    sessionVersion,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const payloadBytes = encoder.encode(JSON.stringify(payload));
  const payloadBase64 = base64UrlEncode(payloadBytes);
  const key = await importSigningKey(secret);
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(payloadBase64),
  );

  return `${payloadBase64}.${base64UrlEncode(new Uint8Array(signature))}`;
}

export async function verifyTableSessionToken(
  token: string,
  secret: string,
) {
  try {
    return await verifyTableSessionTokenUnsafe(token, secret);
  } catch {
    return { valid: false, reason: "Malformed session token.", payload: null };
  }
}

async function verifyTableSessionTokenUnsafe(
  token: string,
  secret: string,
) {
  const [payloadBase64, signatureBase64] = token.split(".");

  if (!payloadBase64 || !signatureBase64) {
    return { valid: false, reason: "Malformed session token.", payload: null };
  }

  const key = await importSigningKey(secret);
  const signature = base64UrlDecode(signatureBase64);
  const verified = await crypto.subtle.verify(
    "HMAC",
    key,
    signature,
    encoder.encode(payloadBase64),
  );

  if (!verified) {
    return { valid: false, reason: "Invalid session token signature.", payload: null };
  }

  const payloadJson = new TextDecoder().decode(base64UrlDecode(payloadBase64));
  const payload = JSON.parse(payloadJson) as Partial<TableSessionPayload>;

  if (
    !payload ||
    typeof payload.tableUuid !== "string" ||
    typeof payload.sessionVersion !== "number" ||
    !Number.isSafeInteger(payload.sessionVersion) ||
    typeof payload.exp !== "number"
  ) {
    return { valid: false, reason: "Invalid session token payload.", payload: null };
  }

  if (payload.exp <= Math.floor(Date.now() / 1000)) {
    return { valid: false, reason: "Session token has expired.", payload: null };
  }

  return { valid: true, payload: payload as TableSessionPayload };
}
