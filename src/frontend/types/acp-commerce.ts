export type AcpPaymentCurrency = 'USDC'

export type AcpOfferingStatus = 'ACTIVE' | 'PUBLIC' | 'DRAFT' | 'PAUSED'

export type AcpJobStatus =
  | 'REQUESTED'
  | 'PENDING'
  | 'FUNDED'
  | 'RUNNING'
  | 'PROCESSING'
  | 'SUBMITTED'
  | 'EVALUATING'
  | 'APPROVED'
  | 'RELEASED'
  | 'REJECTED'
  | 'REFUNDED'
  | 'EXPIRED'
  | 'DISPUTED'
  | 'COMPLETED'
  | 'FAILED'
  | 'SELLING'

export type AcpJobRole = 'BUYER' | 'SELLER' | 'EVALUATOR'

export type AcpSchemaProperty = {
  type?: 'string' | 'number' | 'boolean'
  title?: string
  description?: string
  default?: string | number | boolean
  enum?: string[]
  ui?: 'input' | 'textarea'
}

export type AcpJsonSchema = {
  type: 'object'
  properties: Record<string, AcpSchemaProperty>
  required?: string[]
}

export type AcpOffering = {
  id: string
  title: string
  shortTitle: string
  description: string
  tokenAddress: string
  tokenSymbol: string
  tokenName: string
  tokenImage: string
  providerName: string
  providerId: string
  providerUserId?: number | null
  providerProfileId?: string | null
  priceUsdc: string
  platformFeeUsdc: string
  linkedTokenMint?: string
  providerAgentAsset?: string
  runtimeLabel: string
  runsCompleted: number
  successRate: number
  status: AcpOfferingStatus
  tags: string[]
  category: 'Analytics' | 'Content' | 'Creative' | 'Social'
  accent: 'violet' | 'pink' | 'green' | 'orange' | 'cyan'
  inputSchema: AcpJsonSchema
  outputPreview: unknown
  handlerCode: string
  handlerVersionId?: string | null
  handlerArtifactUri?: string | null
  handlerArtifactHash?: string | null
  evaluatorPolicy?: 'BUYER' | 'IDOLLY_PLATFORM'
  createdAt?: string
  updatedAt?: string
}

export type AcpJob = {
  id: string
  offeringId: string
  title: string
  tokenSymbol: string
  tokenImage: string
  providerName: string
  status: AcpJobStatus
  payoutUsdc: string
  createdAt: string
  updatedAt: string
  input: Record<string, unknown>
  result?: unknown
  runId?: string
  escrowAccount?: string
  settlementAsset?: AcpPaymentCurrency
  buyerWallet?: string
  providerProfileId?: string | null
  linkedTokenMint?: string
  providerAgentAsset?: string
  deadlineUnix?: number | null
  roles?: AcpJobRole[]
  quote?: AcpJobQuote
  escrow?: Record<string, any> | null
  run?: Record<string, any> | null
  evaluation?: Record<string, any> | null
  trace: Array<{
    label: string
    status: 'COMPLETED' | 'IN_PROGRESS' | 'PENDING' | 'FAILED'
  }>
}

export type AcpAgentTokenBindingStatus =
  | 'TOKEN_UNLINKED'
  | 'PENDING_LINK'
  | 'LINKED'
  | 'SUPERSEDED'

export type AcpProviderProfileStatus = 'DISCOVERED' | 'ACTIVATED' | 'SUSPENDED'

export type AcpProviderProfile = {
  id: string
  ownerUserId: number
  agentId?: string | null
  metaplexAgentAsset: string
  metaplexAgentRegistryId?: string | null
  linkedTokenMint: string
  tokenSymbol: string
  tokenName: string
  tokenImage?: string | null
  creatorWallet: string
  status: AcpProviderProfileStatus
  services: string[]
  activatedAt?: string | null
  createdAt?: string
  updatedAt?: string
}

export type AcpAgentTokenBinding = {
  id: string
  agentId: string
  agentAsset: string
  tokenMint: string
  tokenSymbol: string
  dbcPoolAddress: string
  dammPoolAddress?: string | null
  creatorWallet: string
  agentTokenBindingPda?: string | null
  bindingMode: string
  linkIntentTransaction?: string | null
  linkIntentTxHash?: string | null
  status: AcpAgentTokenBindingStatus
  verification?: Record<string, boolean>
  createdAt?: string
  updatedAt?: string
}

export type AcpAgent = {
  id: string
  ownerUserId: number
  name: string
  slug: string
  bio?: string | null
  imageUrl?: string | null
  services: string[]
  agentAsset: string
  agentIdentityPda: string
  agentWalletPda: string
  registryStatus: 'REGISTERED' | 'PENDING' | 'FAILED'
  tokenBindingStatus: AcpAgentTokenBindingStatus
  linkedToken: AcpAgentTokenBinding | null
  createdAt?: string
  updatedAt?: string
}

export type AcpJobQuote = {
  offeringId: string
  priceUsdc: number
  totalUsdc: number
  providerAmountUsdc: number
  platformAmountUsdc: number
  burnOrBuybackAmountUsdc: number
  evaluatorAmountUsdc: number
  feePolicy: {
    id?: string | null
    policyKey?: string
    version?: number
    source?: 'db' | 'env'
    providerBps: number
    platformBps: number
    burnOrBuybackBps: number
    evaluatorBps: number
  }
  settlementAsset: 'USDC'
  network: 'solana-devnet'
}

export type AcpFeePolicy = {
  id: string | null
  policyKey: string
  version: number
  source: 'db' | 'env'
  network: 'solana-devnet'
  providerBps: number
  platformBps: number
  burnOrBuybackBps: number
  evaluatorBps: number
  effectiveFrom?: string | null
  effectiveUntil?: string | null
}

export type AcpJobEvent = {
  id: string
  jobId: string
  eventType: string
  actorUserId?: number | null
  actorWallet?: string | null
  previousStatus?: string | null
  nextStatus?: string | null
  txHash?: string | null
  metadata?: Record<string, any>
  createdAt?: string
}

export type AcpJobEvaluation = {
  id: string
  jobId: string
  evaluatorUserId?: number | null
  evaluatorWallet?: string | null
  decision: 'APPROVED' | 'REJECTED'
  score?: number | null
  reason?: string | null
  deliverableHash?: string | null
  submitTxHash?: string | null
  metadata?: Record<string, any>
  createdAt?: string
}

export type AcpSettlement = {
  id: string
  jobId: string
  settlementType: 'RELEASE' | 'REFUND' | 'CANCEL_EXPIRED'
  status: 'PREPARED' | 'CONFIRMED' | 'FAILED'
  totalUsdc: number
  providerAmountUsdc: number
  platformAmountUsdc: number
  buybackAmountUsdc: number
  evaluatorAmountUsdc: number
  txHash?: string | null
  feePolicy?: Record<string, any>
  metadata?: Record<string, any>
  createdAt?: string
  updatedAt?: string
}

export type AcpEscrowTransaction = {
  success?: boolean
  requiresProgramDeploy?: boolean
  programId?: string
  jobEscrowPda?: string
  vaultAta?: string
  transaction?: string
  transactionDescription?: string
  message?: string
  accounts?: Record<string, string>
}

export type AcpBuybackBurn = {
  id: string
  jobId: string
  agentId: string
  providerAgentAsset: string
  linkedTokenMint: string
  linkedTokenSymbol: string
  amountUsdc: number
  status:
    | 'PENDING'
    | 'PROCESSING'
    | 'SWAP_TX_READY'
    | 'SWAP_SUBMITTED'
    | 'BURN_TX_READY'
    | 'BURN_SUBMITTED'
    | 'COMPLETED'
    | 'FAILED'
  swapTxHash?: string | null
  burnTxHash?: string | null
  errorMessage?: string | null
  metadata?: Record<string, any>
  createdAt?: string
  updatedAt?: string
}

export type AcpUsdcBalance = {
  walletAddress: string
  usdcMint: string
  ata: string
  balance: string
  decimals: number
  network: 'devnet'
}

export type AcpTransactionDetail = {
  txHash: string
  found: boolean
  successful: boolean
  slot?: number
  confirmationStatus?: string | null
  confirmations?: number | null
  err?: unknown
  blockTime?: number | null
  fee?: number | null
  network: 'devnet'
  explorerUrl?: string
  signers?: string[]
  accountKeys?: Array<{
    pubkey: string
    signer: boolean
    writable: boolean
    source?: string
  }>
  instructions?: Array<{
    index: number
    program?: string
    programId: string
    parsed?: unknown
    type?: string
  }>
  tokenBalanceChanges?: Array<{
    accountIndex: number
    mint: string
    owner?: string
    programId?: string
    preAmount: string
    postAmount: string
    deltaAmount: string
    decimals: number
    uiDelta: number
  }>
  solBalanceChanges?: Array<{
    accountIndex: number
    pubkey: string
    preLamports: number
    postLamports: number
    deltaLamports: number
  }>
  message?: string
}

export type AcpWalletSnapshot = {
  balanceUsdc: string
  lockedUsdc: string
  pendingUsdc: string
  totalSpentUsdc: string
  jobsCompleted: number
  averageCostUsdc: string
  tier: string
  tierProgress: string
}

export type AcpHandlerDraft = {
  draftId: string
  name: string
  title: string
  description: string
  inputSchema: AcpJsonSchema
  outputSchema: Record<string, unknown>
  code: string
  testCases: Array<{
    name: string
    input: Record<string, unknown>
    context: Record<string, unknown>
    expectedShape: Record<string, unknown>
  }>
  tags: string[]
  estimatedRuntimeMs: number
}

export type AcpRunResponse = {
  jobId: string
  runId: string
  status: 'SUBMITTED' | 'FAILED' | 'TIMEOUT'
  startedAt: string
  finishedAt: string
  durationMs: number
  stdout: string
  stderr: string
  returnValue: unknown
  deliverable: {
    type: 'json' | 'text' | 'image' | 'file'
    value?: unknown
    uri?: string
    hash?: string
  }
  error?: {
    code: string
    message: string
  } | null
}
