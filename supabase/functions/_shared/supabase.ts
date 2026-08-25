import { createClient } from "jsr:@supabase/supabase-js@2";

function getEnv(name: string): string {
  const value = Deno.env.get(name);

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

export function createAdminClient() {
  return createClient(
    getEnv("SUPABASE_URL"),
    getEnv("SUPABASE_SERVICE_ROLE_KEY"),
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    },
  );
}

export function getTableSessionSecret() {
  return getEnv("TABLE_SESSION_SECRET");
}

export function getPinPepper() {
  return Deno.env.get("PIN_PEPPER") ?? getTableSessionSecret();
}
