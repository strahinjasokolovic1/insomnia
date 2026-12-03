import {
  handleOptions,
  internalErrorResponse,
  jsonResponse,
  RequestError,
} from "../_shared/cors.ts";
import {
  readJson,
  requireTableSession,
} from "../_shared/request.ts";
import { enforceTableRateLimit } from "../_shared/rate-limit.ts";
import { createAdminClient } from "../_shared/supabase.ts";

type UploadPartyPhotoRequest = {
  imageBase64?: string;
  tableSessionToken?: string;
};

const BUCKET = "party-photos";
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
// Base64 grows the payload by 4/3, plus the data URL prefix and the token.
const MAX_BODY_BYTES = Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 16 * 1024;

function estimateBase64Size(base64: string) {
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

function startsWith(bytes: Uint8Array, signature: number[], offset = 0) {
  return signature.every((value, index) => bytes[offset + index] === value);
}

// The stored content type comes from the file's own bytes, never from the
// client, so a crafted payload cannot be served as HTML or SVG.
function detectImageType(bytes: Uint8Array) {
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return { contentType: "image/webp", extension: "webp" };
  }
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
    return { contentType: "image/jpeg", extension: "jpg" };
  }
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { contentType: "image/png", extension: "png" };
  }

  return null;
}

function decodeDataUrl(imageBase64: string) {
  const match = imageBase64.match(/^data:([^;,]+);base64,([A-Za-z0-9+/=]+)$/);

  if (!match) {
    throw new RequestError(400, "invalid_image", "Invalid image payload.");
  }

  const [, , data] = match;
  if (estimateBase64Size(data) > MAX_IMAGE_BYTES) {
    throw new RequestError(413, "image_too_large", "Image exceeds the 2MB upload limit.");
  }

  let binary: string;
  try {
    binary = atob(data);
  } catch {
    throw new RequestError(400, "invalid_image", "Invalid image payload.");
  }

  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  const type = detectImageType(bytes);
  if (!type) {
    throw new RequestError(
      415,
      "unsupported_image",
      "Unsupported file type. Use JPEG, PNG or WebP.",
    );
  }

  return { bytes, ...type };
}

function isOwnPhoto(name: string, idTable: number) {
  return name.startsWith(`table${idTable}-`) || name.startsWith(`table${idTable}.`);
}

Deno.serve(async (request) => {
  const optionsResponse = handleOptions(request);
  if (optionsResponse) return optionsResponse;

  try {
    const {
      imageBase64,
      tableSessionToken,
    } = await readJson<UploadPartyPhotoRequest>(request, MAX_BODY_BYTES);
    const session = await requireTableSession(tableSessionToken);
    if (session.error) return session.error;
    const tableUuid = session.tableUuid!;

    if (!imageBase64 || typeof imageBase64 !== "string") {
      return jsonResponse({ error: "Missing image payload." }, { status: 400 });
    }

    const rateLimitError = await enforceTableRateLimit({
      action: "upload_party_photo",
      limit: 4,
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

    const { bytes, contentType, extension } = decodeDataUrl(imageBase64);
    // A new name per upload: browsers and the CDN never serve a stale photo.
    const fileName = `table${table.idTable}-${Date.now()}.${extension}`;

    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(fileName, bytes, {
        cacheControl: "31536000",
        contentType,
        upsert: false,
      });

    if (uploadError) {
      return internalErrorResponse();
    }

    const { error: updateError } = await supabase
      .from("Table")
      .update({ party_photo: fileName })
      .eq("idTable", table.idTable);

    if (updateError) {
      await supabase.storage.from(BUCKET).remove([fileName]);
      return internalErrorResponse();
    }

    // Best effort: remove this table's previous photos.
    const { data: existing } = await supabase.storage
      .from(BUCKET)
      .list("", { limit: 100, search: `table${table.idTable}` });
    const stale = (existing ?? [])
      .map((file) => file.name)
      .filter((name) => name !== fileName && isOwnPhoto(name, Number(table.idTable)));
    if (stale.length) {
      await supabase.storage.from(BUCKET).remove(stale);
    }

    return jsonResponse({ fileName });
  } catch (error) {
    return internalErrorResponse(error);
  }
});
