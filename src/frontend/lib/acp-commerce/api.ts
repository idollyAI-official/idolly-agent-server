import type {
  AcpAgent,
  AcpBuybackBurn,
  AcpFeePolicy,
  AcpAgentTokenBinding,
  AcpProviderProfile,
  AcpEscrowTransaction,
  AcpJobEvaluation,
  AcpJobEvent,
  AcpJob,
  AcpJobQuote,
  AcpJobStatus,
  AcpJsonSchema,
  AcpOffering,
  AcpSettlement,
  AcpTransactionDetail,
  AcpUsdcBalance,
} from '@/types/acp-commerce'

type RequestOptions = {
  token?: string
  method?: 'GET' | 'POST' | 'PATCH'
  body?: unknown
}

type AcpEnvelope<T> = {
  status?: string
  data?: T
  errorCode?: unknown
  message?: string
}

const DEFAULT_INPUT_SCHEMA: AcpJsonSchema = {
  type: 'object',
  properties: {
    prompt: {
      type: 'string',
      title: 'Prompt',
      default: 'Run this job with the linked agent token context.',
    },
  },
}

const categoryAccent: Record<string, AcpOffering['accent']> = {
  analytics: 'violet',
  content: 'pink',
  creative: 'orange',
  social: 'cyan',
  image: 'orange',
  sentiment: 'green',
  agent: 'violet',
}

function authHeaders(token?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  return headers
}

async function acpFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await fetch(`/api/acp-commerce${path}`, {
    method: options.method || 'GET',
    headers: authHeaders(options.token),
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    cache: 'no-store',
  })
  const payload = (await response.json().catch(() => ({}))) as AcpEnvelope<T>

  if (!response.ok || payload.status === 'FAIL') {
    const dataMessage =
      typeof (payload as any).data?.message === 'string' ? (payload as any).data.message : null
    const errorMessage = typeof (payload as any).error === 'string' ? (payload as any).error : null
    const message =
      typeof payload.message === 'string'
        ? payload.message
        : dataMessage || errorMessage
          ? dataMessage || errorMessage
        : `ACP request failed: ${response.status}`
    throw new Error(message)
  }

  return (payload.data ?? (payload as T)) as T
}

function normalizeCategory(value?: string): AcpOffering['category'] {
  const lower = (value || '').toLowerCase()
  if (lower.includes('content')) return 'Content'
  if (lower.includes('creative') || lower.includes('image')) return 'Creative'
  if (lower.includes('social')) return 'Social'
  return 'Analytics'
}

function normalizeStatus(status?: string): AcpJobStatus {
  return (status || 'REQUESTED') as AcpJobStatus
}

export function normalizeOffering(raw: any): AcpOffering {
  const category = normalizeCategory(raw.category)
  const price = String(raw.priceUsdc ?? raw.priceSol ?? '0')
  const tokenSymbol = raw.linkedTokenSymbol || raw.tokenSymbol || 'LINKED'
  const tags = Array.isArray(raw.tags) && raw.tags.length ? raw.tags : [category]
  const runtimeSeconds = Number(raw.runtimeSeconds || 120)
  const providerUserId =
    raw.providerUserId === undefined || raw.providerUserId === null
      ? null
      : Number(raw.providerUserId)

  return {
    id: raw.id,
    title: raw.title,
    shortTitle: raw.shortTitle || raw.title,
    description: raw.description || '',
    tokenAddress: raw.linkedTokenMint || raw.tokenAddress || '',
    tokenSymbol,
    tokenName: raw.tokenName || tokenSymbol,
    tokenImage: raw.tokenImage || '/images/idol-female.png',
    providerName: raw.providerName || `${tokenSymbol} Agent`,
    providerId: raw.agentId || raw.providerId || raw.providerAgentAsset || '',
    providerUserId: providerUserId !== null && Number.isFinite(providerUserId) ? providerUserId : null,
    providerProfileId: raw.providerProfileId,
    priceUsdc: price,
    platformFeeUsdc: String(raw.platformFeeUsdc ?? '0'),
    linkedTokenMint: raw.linkedTokenMint,
    providerAgentAsset: raw.providerAgentAsset,
    runtimeLabel: raw.runtimeLabel || `~${Math.max(1, Math.ceil(runtimeSeconds / 60))} min`,
    runsCompleted: Number(raw.runsCompleted || 0),
    successRate: Number(raw.successRate || 95),
    status: raw.status || 'PUBLIC',
    tags,
    category,
    accent: categoryAccent[(raw.category || category).toLowerCase()] || 'violet',
    inputSchema: raw.inputSchema || DEFAULT_INPUT_SCHEMA,
    outputPreview: raw.outputPreview || { pending: true },
    handlerCode: raw.handlerCode || '',
    handlerVersionId: raw.handlerVersionId,
    handlerArtifactUri: raw.handlerArtifactUri,
    handlerArtifactHash: raw.handlerArtifactHash,
    evaluatorPolicy: raw.evaluatorPolicy,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  }
}

function traceForJob(status: AcpJobStatus): AcpJob['trace'] {
  return [
    { label: 'Create job', status: 'COMPLETED' },
    {
      label: 'Fund USDC escrow',
      status: ['FUNDED', 'RUNNING', 'SUBMITTED', 'EVALUATING', 'APPROVED', 'RELEASED', 'COMPLETED'].includes(status)
        ? 'COMPLETED'
        : 'PENDING',
    },
    {
      label: 'Execute handler',
      status: ['RUNNING'].includes(status)
        ? 'IN_PROGRESS'
        : ['SUBMITTED', 'EVALUATING', 'APPROVED', 'RELEASED', 'COMPLETED'].includes(status)
          ? 'COMPLETED'
          : 'PENDING',
    },
    {
      label: 'Evaluate result',
      status: ['APPROVED', 'RELEASED', 'COMPLETED'].includes(status)
        ? 'COMPLETED'
        : ['REJECTED', 'REFUNDED', 'FAILED', 'DISPUTED'].includes(status)
          ? 'FAILED'
          : 'PENDING',
    },
    {
      label: 'Settle escrow',
      status: ['RELEASED', 'COMPLETED'].includes(status)
        ? 'COMPLETED'
        : ['REFUNDED'].includes(status)
          ? 'FAILED'
          : 'PENDING',
    },
  ]
}

export function normalizeJob(raw: any, offering?: AcpOffering): AcpJob {
  const status = normalizeStatus(raw.status)
  const price = String(raw.quote?.totalUsdc ?? raw.payoutUsdc ?? raw.payoutSol ?? offering?.priceUsdc ?? '0')
  const tokenSymbol = raw.linkedTokenSymbol || offering?.tokenSymbol || 'LINKED'
  const runResponse = raw.run?.response
  const result =
    runResponse?.deliverable?.value ??
    runResponse?.returnValue ??
    raw.result ??
    raw.run ??
    undefined

  return {
    id: raw.id,
    offeringId: raw.offeringId,
    title: raw.title || offering?.title || 'ACP Job',
    tokenSymbol,
    tokenImage: raw.tokenImage || offering?.tokenImage || '/images/idol-female.png',
    providerName: raw.providerName || offering?.providerName || `${tokenSymbol} Agent`,
    status,
    payoutUsdc: price,
    createdAt: raw.createdAt ? new Date(raw.createdAt).toLocaleString() : new Date().toLocaleString(),
    updatedAt: raw.updatedAt ? new Date(raw.updatedAt).toLocaleString() : new Date().toLocaleString(),
    input: raw.input || {},
    result,
    runId: raw.runId || raw.run?.runId || raw.run?.response?.runId,
    escrowAccount: raw.escrowAccount || raw.escrow?.createJob?.jobEscrowPda || raw.escrow?.jobEscrowPda,
    settlementAsset: 'USDC',
    buyerWallet: raw.buyerWallet,
    providerProfileId: raw.providerProfileId,
    linkedTokenMint: raw.linkedTokenMint,
    providerAgentAsset: raw.providerAgentAsset,
    deadlineUnix: raw.deadlineUnix,
    roles: Array.isArray(raw.roles) ? raw.roles : undefined,
    quote: raw.quote,
    escrow: raw.escrow,
    run: raw.run,
    evaluation: raw.evaluation,
    trace: raw.trace || traceForJob(status),
  }
}

export async function listOfferings() {
  return (await acpFetch<any[]>('/offerings')).map(normalizeOffering)
}

export async function getOffering(id: string) {
  return normalizeOffering(await acpFetch<any>(`/offerings/${id}`))
}

export async function createOffering(
  token: string,
  body: {
    providerProfileId?: string
    agentId?: string
    title: string
    shortTitle?: string
    description: string
    priceUsdc: number
    category?: string
    tags?: string[]
    runtimeSeconds?: number
    handlerVersionId?: string
    handlerArtifactUri?: string
    handlerArtifactHash?: string
    inputSchema?: AcpJsonSchema
    outputPreview?: Record<string, unknown>
    status?: 'DRAFT' | 'PUBLIC' | 'PAUSED'
  },
) {
  return normalizeOffering(await acpFetch<any>('/offerings', { method: 'POST', token, body }))
}

export async function listMyAgents(token: string) {
  return acpFetch<AcpAgent[]>('/agents/my', { token })
}

export async function listMyProviderProfiles(token: string) {
  return acpFetch<AcpProviderProfile[]>('/provider-profiles/my', { token })
}

export async function activateProviderProfile(
  token: string,
  body: {
    tokenMint?: string
    metaplexAgentAsset?: string
    ownerWallet?: string
  },
) {
  return acpFetch<AcpProviderProfile>('/provider-profiles/activate', {
    method: 'POST',
    token,
    body,
  })
}

export async function createAgent(
  token: string,
  body: {
    name: string
    slug: string
    bio?: string
    imageUrl?: string
    services?: string[]
    creatorWallet?: string
  },
) {
  return acpFetch<AcpAgent>('/agents', { method: 'POST', token, body })
}

export async function linkToken(
  token: string,
  agentId: string,
  body: {
    tokenMint: string
    dbcPoolAddress?: string
    dammPoolAddress?: string
    requesterWallet: string
  },
) {
  return acpFetch<AcpAgentTokenBinding>(`/agents/${agentId}/link-token`, {
    method: 'POST',
    token,
    body,
  })
}

export async function confirmTokenLink(
  token: string,
  agentId: string,
  body: {
    bindingId: string
    txHash: string
  },
) {
  return acpFetch<AcpAgentTokenBinding>(`/agents/${agentId}/link-token/confirm`, {
    method: 'POST',
    token,
    body,
  })
}

export async function refreshTokenLink(token: string, agentId: string, bindingId: string) {
  return acpFetch<AcpAgentTokenBinding>(`/agents/${agentId}/link-token/${bindingId}/refresh`, {
    method: 'POST',
    token,
    body: {},
  })
}

export async function quoteJob(offeringId: string) {
  return acpFetch<AcpJobQuote>('/jobs/quote', {
    method: 'POST',
    body: { offeringId },
  })
}

export async function createJob(
  token: string,
  body: {
    offeringId: string
    buyerWallet: string
    input?: Record<string, unknown>
    idempotencyKey?: string
  },
) {
  return normalizeJob(await acpFetch<any>('/jobs', { method: 'POST', token, body }))
}

export async function fundJob(
  token: string,
  jobId: string,
  body: {
    stage?: 'CREATE_ESCROW' | 'FUND_ESCROW'
    txHash?: string
    createTxHash?: string
    fundingTxHash?: string
    buyerWallet?: string
  } = {},
) {
  return normalizeJob(await acpFetch<any>(`/jobs/${jobId}/fund`, { method: 'POST', token, body }))
}

export async function runJob(
  token: string,
  jobId: string,
  body: { executionGrant?: string; submitTxHash?: string; submitterWallet?: string } = {},
) {
  return normalizeJob(
    await acpFetch<any>(`/jobs/${jobId}/run`, {
      method: 'POST',
      token,
      body,
    }),
  )
}

export async function getJob(jobId: string) {
  return normalizeJob(await acpFetch<any>(`/jobs/${jobId}`))
}

export async function getJobBuybackBurn(jobId: string) {
  return acpFetch<AcpBuybackBurn | null>(`/jobs/${jobId}/buyback-burn`)
}

export async function getBuybackBurn(buybackId: string) {
  return acpFetch<AcpBuybackBurn>(`/buyback-burn/${buybackId}`)
}

export async function getTransactionDetail(txHash: string) {
  return acpFetch<AcpTransactionDetail>(`/transactions/${encodeURIComponent(txHash)}`)
}

export async function recordBuybackSwapSubmitted(
  token: string,
  buybackId: string,
  body: { txHash: string; burnAmountRaw: string },
) {
  return acpFetch<AcpBuybackBurn>(`/buyback-burn/${buybackId}/swap-submitted`, {
    method: 'POST',
    token,
    body,
  })
}

export async function recordBuybackBurnSubmitted(
  token: string,
  buybackId: string,
  body: { txHash: string },
) {
  return acpFetch<AcpBuybackBurn>(`/buyback-burn/${buybackId}/burn-submitted`, {
    method: 'POST',
    token,
    body,
  })
}

export async function getWalletUsdcBalance(walletAddress: string) {
  return acpFetch<AcpUsdcBalance>(`/wallets/${walletAddress}/usdc-balance`)
}

export async function getFeePolicy() {
  return acpFetch<AcpFeePolicy>('/fee-policy')
}

export async function listJobEvents(token: string, jobId: string) {
  return acpFetch<AcpJobEvent[]>(`/jobs/${jobId}/events`, { token })
}

export async function listJobEvaluations(token: string, jobId: string) {
  return acpFetch<AcpJobEvaluation[]>(`/jobs/${jobId}/evaluations`, { token })
}

export async function listJobSettlements(token: string, jobId: string) {
  return acpFetch<AcpSettlement[]>(`/jobs/${jobId}/settlements`, { token })
}

export async function evaluateJob(
  token: string,
  jobId: string,
  body: { decision: 'APPROVED' | 'REJECTED'; reason?: string; score?: number; evaluatorWallet?: string },
) {
  return normalizeJob(await acpFetch<any>(`/jobs/${jobId}/evaluate`, { method: 'POST', token, body }))
}

export async function releaseJob(
  token: string,
  jobId: string,
  body: { txHash?: string; evaluatorWallet?: string; providerWallet?: string } = {},
) {
  return normalizeJob(await acpFetch<any>(`/jobs/${jobId}/release`, { method: 'POST', token, body }))
}

export async function refundJob(
  token: string,
  jobId: string,
  body: { txHash?: string; evaluatorWallet?: string; buyerWallet?: string } = {},
) {
  return normalizeJob(await acpFetch<any>(`/jobs/${jobId}/refund`, { method: 'POST', token, body }))
}

export async function listMyJobs(token: string) {
  return (await acpFetch<any[]>('/my/jobs', { token })).map((job) => normalizeJob(job))
}

export function getEscrowTransaction(job: AcpJob, stage: 'CREATE_ESCROW' | 'FUND_ESCROW'): AcpEscrowTransaction | null {
  if (stage === 'CREATE_ESCROW') {
    return (job.escrow?.createJob || null) as AcpEscrowTransaction | null
  }
  return (job.escrow?.fund || null) as AcpEscrowTransaction | null
}
