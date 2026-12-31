import 'server-only'
import postgres from 'postgres'
import { supabaseCa } from './supabase-ca'

let connection: ReturnType<typeof postgres>
export function database() {
  // The integration may append driver-specific options. TLS and pooling are configured below.
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL?.split('?')[0]
  if (!url) throw Error('Missing Supabase database URL')
  const host = new URL(url).hostname
  const ssl = host.endsWith('.pooler.supabase.com') || /^db\.[a-z0-9]+\.supabase\.co$/.test(host)
    ? { ca: supabaseCa, rejectUnauthorized: true }
    : 'verify-full'
  const options = {
    types: {
      date: { to: 1082, from: [1082, 1184], serialize: String, parse: String },
      revision: { to: 20, from: [20], serialize: String, parse: Number },
    },
  }
  return connection ??= postgres(url, { ...options, ssl, prepare: false, max: 2, idle_timeout: 20 })
}
