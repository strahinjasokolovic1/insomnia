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
  const { data: allowed, error } = await supabase.rpc("consume_table_rate_limit", {
    p_table_uuid: options.tableUuid,
    p_action: options.action,
    p_limit: options.limit,
    p_window_seconds: options.windowSeconds,
  });

  if (error) {
    return jsonResponse({ error: "Failed to enforce rate limit." }, { status: 500 });
  }

  if (!allowed) {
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

  return null;
}

export async function enforceSourceRateLimit(
  options: SourceRateLimitOptions,
): Promise<Response | null> {
  const supabase = createAdminClient();
  const { data: allowed, error } = await supabase.rpc("consume_source_rate_limit", {
    p_source_key: options.sourceKey,
    p_action: options.action,
    p_limit: options.limit,
    p_window_seconds: options.windowSeconds,
  });

  if (error) {
    return jsonResponse({ error: "Failed to enforce rate limit." }, { status: 500 });
  }

  if (!allowed) {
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

  return null;
}
