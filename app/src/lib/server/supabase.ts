import 'server-only'
import { createClient } from '@supabase/supabase-js'

export function authClient() {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_PUBLISHABLE_KEY
  if (!url || !key || new URL(url).protocol !== 'https:') throw Error('Missing Supabase configuration')
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }).auth
}
