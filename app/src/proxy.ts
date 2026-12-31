import { NextResponse, type NextRequest } from 'next/server'

export function proxy(request: NextRequest) {
  const origin = process.env.MINTSAGE_ORIGIN
  if (!origin || !/^https:\/\/[a-z0-9.-]+$/.test(origin))
    return new NextResponse('Invalid deployment configuration', { status: 503 })
  if (request.headers.get('host') !== new URL(origin).host)
    return new NextResponse('Host rejected', {status: 403})
  const internal = request.nextUrl.pathname.startsWith('/api/internal/')
  if (!['HEAD', 'GET'].includes(request.method) &&
      request.headers.get('origin') !== origin &&
      !(internal && !request.headers.has('origin')))
    return new NextResponse('Origin rejected', {status: 403})
  return NextResponse.next()
}
