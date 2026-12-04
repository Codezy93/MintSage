import { NextResponse, type NextRequest } from 'next/server'

export function proxy(request: NextRequest) {
  const origin = 'http://127.0.0.1:3000'
  if (request.headers.get('host') !== '127.0.0.1:3000')
    return new NextResponse('Local requests only', {status: 403})
  const internal = request.nextUrl.pathname.startsWith('/api/internal/')
  if (!['HEAD', 'GET'].includes(request.method) &&
      request.headers.get('origin') !== origin &&
      !(internal && !request.headers.has('origin')))
    return new NextResponse('Origin rejected', {status: 403})
  return NextResponse.next()
}
