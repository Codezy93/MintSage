import 'server-only'
import postgres from 'postgres'

let connection: ReturnType<typeof postgres>
export function database() {
  const host = process.env.MINTSAGE_PG_SOCKET
  if (!host?.startsWith('/')) throw new Error('Start the local MintSage database')
  return connection ??= postgres({
    host, port: Number(process.env.PGPORT || 5432), username: 'mintsage', database: 'postgres',
    types: {
      date: { to: 1082, from: [1082, 1184], serialize: String, parse: String },
      revision: { to: 20, from: [20], serialize: String, parse: Number },
    },
  })
}
