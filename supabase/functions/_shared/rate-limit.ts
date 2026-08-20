import { jsonResponse } from "./cors.ts";
import { createAdminClient } from "./supabase.ts";

type TableRateLimitOptions = {
  action: string;
  limit: number;
  tableUuid: string;
  windowSeconds: number;
};

type SourceRateLimitOptions = {
  action: string;
  limit: number;
  sourceKey: string;
  windowSeconds: number;
};

export async function enforceTableRateLimit(
  options: TableRateLimitOptions,
): Promise<Response | null> {
  const supabase = createAdminClient();
  const now = new Date();
  const windowStart = new Date(now.getTime() - options.windowSeconds * 1000)
    .toISOString();

  const { count, error: countError } = await supabase
    .from("table_action_attempts")
    .select("*", { count: "exact", head: true })
    .eq("table_uuid", options.tableUuid)
    .eq("action", options.action)
    .gte("attempted_at", windowStart);

  if (countError) {
    return jsonResponse(
      { error: "Failed to enforce rate limit." },
      { status: 500 },
    );
  }

  if ((count ?? 0) >= options.limit) {
    return jsonResponse(
      {
        error:
          "Too many requests from this table. Please wait before trying again.",
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(options.windowSeconds),
        },
      },
    );
  }

  const { error: insertError } = await supabase
    .from("table_action_attempts")
    .insert({
      action: options.action,
      attempted_at: now.toISOString(),
      table_uuid: options.tableUuid,
    });

  if (insertError) {
    return jsonResponse(
      { error: "Failed to record rate limit state." },
      { status: 500 },
    );
  }

  return null;
}

export async function enforceSourceRateLimit(
  options: SourceRateLimitOptions,
): Promise<Response | null> {
  const supabase = createAdminClient();
  const now = new Date();
  const windowStart = new Date(now.getTime() - options.windowSeconds * 1000)
    .toISOString();

  const { count, error: countError } = await supabase
    .from("request_action_attempts")
    .select("*", { count: "exact", head: true })
    .eq("source_key", options.sourceKey)
    .eq("action", options.action)
    .gte("attempted_at", windowStart);

  if (countError) {
    return jsonResponse(
      { error: "Failed to enforce rate limit." },
      { status: 500 },
    );
  }

  if ((count ?? 0) >= options.limit) {
    return jsonResponse(
      {
        error:
          "Too many requests from this device. Please wait before trying again.",
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(options.windowSeconds),
        },
      },
    );
  }

  const { error: insertError } = await supabase
    .from("request_action_attempts")
    .insert({
      action: options.action,
      attempted_at: now.toISOString(),
      source_key: options.sourceKey,
    });

  if (insertError) {
    return jsonResponse(
      { error: "Failed to record rate limit state." },
      { status: 500 },
    );
  }

  return null;
}
