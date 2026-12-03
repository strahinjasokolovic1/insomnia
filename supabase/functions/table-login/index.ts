import { handleOptions, internalErrorResponse, jsonResponse } from "../_shared/cors.ts";
import { isUuid, readJson } from "../_shared/request.ts";
import {
  createAdminClient,
  getPinPepper,
  getTableSessionSecret,
} from "../_shared/supabase.ts";
import { getSourceKey } from "../_shared/source-key.ts";
import { createTableSessionToken } from "../_shared/table-session.ts";

type TableLoginRequest = {
  pin?: string;
  tableUuid?: string;
};

const MAX_ATTEMPTS = 10;
const MAX_ATTEMPTS_PER_TABLE = 30;
const WINDOW_SECONDS = 300; // 5 minutes

const PBKDF2_ITERATIONS = 210_000;

function encodeBase64(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes));
}

function decodeBase64(value: string) {
  const raw = atob(value);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

async function derivePin(pin: string, salt: Uint8Array, pepper: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(`${pin.trim()}${pepper}`),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    key,
    256,
  );
  return new Uint8Array(bits);
}

async function hashPin(pin: string, pepper: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const derived = await derivePin(pin, salt, pepper);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${encodeBase64(salt)}$${encodeBase64(derived)}`;
}

async function verifyPin(pin: string, storedHash: string, pepper: string) {
  const parts = storedHash.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]);
  if (!Number.isSafeInteger(iterations) || iterations < 100_000 || iterations > 1_000_000) {
    return false;
  }
  const salt = decodeBase64(parts[2]);
  const expected = decodeBase64(parts[3]);
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(`${pin.trim()}${pepper}`),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    key,
    expected.length * 8,
  ));
  if (bits.length !== expected.length) return false;
  return bits.every((value, index) => value === expected[index]);
}

async function legacySha256(pin: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(pin.trim()),
  );
  return Array.from(new Uint8Array(digest))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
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
    if (!isUuid(tableUuid) || typeof pin !== "string") {
      return jsonResponse({ error: "Invalid tableUuid or pin." }, { status: 400 });
    }
    if (!/^\d{4}$/.test(pin)) {
      return jsonResponse({ error: "PIN must contain exactly four digits." }, { status: 400 });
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

    const { data: clubSession, error: sessionError } = await supabase
      .from("club_sessions")
      .select("session_version, is_active")
      .eq("id", true)
      .single();

    if (sessionError || !clubSession?.is_active) {
      return jsonResponse(
        { error: "The club session is not currently active." },
        { status: 423 },
      );
    }

    const { data, error } = await supabase
      .from("Table")
      .select("idTable, pin_hash, waiterCall")
      .eq("uuid", tableUuid)
      .single();

    if (error || !data) {
      return jsonResponse({ error: "Table not found." }, { status: 404 });
    }

    const pepper = getPinPepper();
    const pinValid = Boolean(data.pin_hash) &&
      (data.pin_hash.startsWith("pbkdf2$")
        ? await verifyPin(pin, data.pin_hash, pepper)
        : data.pin_hash === await legacySha256(pin));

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

    if (data.pin_hash && !data.pin_hash.startsWith("pbkdf2$")) {
      await supabase
        .from("Table")
        .update({ pin_hash: await hashPin(pin, pepper) })
        .eq("idTable", data.idTable);
    }

    const tableSessionToken = await createTableSessionToken(
      tableUuid,
      getTableSessionSecret(),
      Number(clubSession.session_version),
    );

    return jsonResponse({
      table: {
        idTable: data.idTable,
        waiterCall: Boolean(data.waiterCall),
      },
      tableSessionToken,
    });
  } catch (error) {
    return internalErrorResponse(error);
  }
});
