import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

/** @type {import('@supabase/supabase-js').SupabaseClient | undefined} */
let supabaseClient

function getSupabaseClient() {
  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY')
  }

  if (!supabaseClient) {
    supabaseClient = createClient(supabaseUrl, supabaseKey)
  }

  return supabaseClient
}

/** @type {import('@supabase/supabase-js').SupabaseClient} */
export const supabase = new Proxy({}, {
  get(_target, property) {
    return Reflect.get(getSupabaseClient(), property)
  },
})
