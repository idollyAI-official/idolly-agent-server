import { NextRequest } from 'next/server'

import { fallbackDraft, proxyAcpAgentRequest } from '@/app/api/acp/_utils'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(req: NextRequest) {
  return proxyAcpAgentRequest(req, '/v1/acp/handlers/synthesize', 'POST', (body) => fallbackDraft(body))
}
