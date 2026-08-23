import { handleOptions, internalErrorResponse, jsonResponse } from "../_shared/cors.ts";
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

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

function estimateBase64Size(base64: string) {
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

function decodeDataUrl(imageBase64: string) {
  const match = imageBase64.match(/^data:(.+);base64,(.+)$/);

  if (!match) {
    throw new Error("Invalid image payload.");
  }

  const [, mimeType, data] = match;
  if (!mimeType.startsWith("image/")) {
    throw new Error("Unsupported file type.");
  }

  if (estimateBase64Size(data) > MAX_IMAGE_BYTES) {
    throw new Error("Image exceeds the 2MB upload limit.");
  }

  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  // Always use image/webp regardless of what the client claims,
  // to prevent stored XSS via attacker-controlled content-type.
  return { bytes, contentType: "image/webp" };
}

Deno.serve(async (request) => {
  const optionsResponse = handleOptions(request);
  if (optionsResponse) return optionsResponse;

  try {
    const {
      imageBase64,
      tableSessionToken,
    } = await readJson<UploadPartyPhotoRequest>(request);
    const session = await requireTableSession(tableSessionToken);
    if (session.error) return session.error;
    const tableUuid = session.tableUuid!;

    if (!imageBase64) {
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

    const { bytes, contentType } = decodeDataUrl(imageBase64);
    const fileName = `table${table.idTable}.webp`;

    const { error: uploadError } = await supabase.storage
      .from("party-photos")
      .upload(fileName, bytes, {
        cacheControl: "0",
        contentType,
        upsert: true,
      });

    if (uploadError) {
      return internalErrorResponse();
    }

    const { error: updateError } = await supabase
      .from("Table")
      .update({ party_photo: fileName })
      .eq("idTable", table.idTable);

    if (updateError) {
      return internalErrorResponse();
    }

    return jsonResponse({ fileName });
  } catch (error) {
    const clientErrors = [
      "Invalid image payload.",
      "Unsupported file type.",
      "Image exceeds the 2MB upload limit.",
    ];
    if (error instanceof Error && clientErrors.includes(error.message)) {
      return jsonResponse({ error: error.message }, { status: 400 });
    }

    return internalErrorResponse();
  }
});
