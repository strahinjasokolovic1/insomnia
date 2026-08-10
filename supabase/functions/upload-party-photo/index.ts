import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import {
  readJson,
  requireTableSession,
} from "../_shared/request.ts";
import { createAdminClient } from "../_shared/supabase.ts";

type UploadPartyPhotoRequest = {
  imageBase64?: string;
  tableSessionToken?: string;
  tableUuid?: string;
};

function decodeDataUrl(imageBase64: string) {
  const match = imageBase64.match(/^data:(.+);base64,(.+)$/);

  if (!match) {
    throw new Error("Invalid image payload.");
  }

  const [, , data] = match;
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
      tableUuid,
      tableSessionToken,
    } = await readJson<UploadPartyPhotoRequest>(request);
    const session = await requireTableSession(tableUuid ?? "", tableSessionToken);
    if (session.error) return session.error;

    if (!imageBase64) {
      return jsonResponse({ error: "Missing image payload." }, { status: 400 });
    }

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
      return jsonResponse({ error: uploadError.message }, { status: 500 });
    }

    const { error: updateError } = await supabase
      .from("Table")
      .update({ party_photo: fileName })
      .eq("idTable", table.idTable);

    if (updateError) {
      return jsonResponse({ error: updateError.message }, { status: 500 });
    }

    return jsonResponse({ fileName });
  } catch (error) {
    return jsonResponse(
      { error: error instanceof Error ? error.message : "Unexpected error." },
      { status: 500 },
    );
  }
});
