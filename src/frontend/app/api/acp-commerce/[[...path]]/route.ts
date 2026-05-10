import { TRADE_SERVER_URL } from '@/app/api/isServer'
import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

type RouteContext = {
  params: {
    path?: string[]
  }
}

async function proxyAcpCommerce(req: NextRequest, context: RouteContext) {
  const targetPath = context.params.path?.join('/') || ''
  const search = req.nextUrl.search || ''
  const targetUrl = `${TRADE_SERVER_URL}/v1/acp${targetPath ? `/${targetPath}` : ''}${search}`
  const headers = new Headers()

  const authorization = req.headers.get('authorization') || getSessionAuthorization(req)
  if (authorization) headers.set('authorization', authorization)
  headers.set('content-type', req.headers.get('content-type') || 'application/json')

  const init: RequestInit = {
    method: req.method,
    headers,
    cache: 'no-store',
  }

  if (!['GET', 'HEAD'].includes(req.method)) {
    const body = await req.text()
    if (body.length > 0) {
      init.body = body
    } else {
      headers.delete('content-type')
    }
  }

  try {
    const response = await fetch(targetUrl, init)
    const text = await response.text()
    const contentType = response.headers.get('content-type') || 'application/json'

    return new NextResponse(text, {
      status: response.status,
      headers: { 'content-type': contentType },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return NextResponse.json(
      {
        status: 'FAIL',
        errorCode: 'ACP_COMMERCE_PROXY_ERROR',
        data: { message },
      },
      { status: 502 },
    )
  }
}

function getSessionAuthorization(req: NextRequest) {
  const sessionCookie = req.cookies.get('session')?.value
  if (!sessionCookie) return null
  try {
    const session = JSON.parse(sessionCookie) as { accessToken?: string }
    return session.accessToken ? `Bearer ${session.accessToken}` : null
  } catch {
    return null
  }
}

export async function GET(req: NextRequest, context: RouteContext) {
  return proxyAcpCommerce(req, context)
}

export async function POST(req: NextRequest, context: RouteContext) {
  return proxyAcpCommerce(req, context)
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  return proxyAcpCommerce(req, context)
}
