'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import {
  ArrowRight,
  BarChart3,
  Bot,
  ChevronDown,
  CheckCircle2,
  Clock3,
  Code2,
  Eye,
  ExternalLink,
  FileText,
  Globe2,
  ImageIcon,
  Loader2,
  MessageSquareText,
  Mic,
  Music,
  Paperclip,
  Play,
  Plus,
  ReceiptText,
  RefreshCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Video,
  WalletCards,
  Wand2,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react'

import { useGetCoinsCreated } from '@/lib/hooks/useGetCoinsCreated'
import { useGetCoinsXConnected } from '@/lib/hooks/useGetCoinsXConnected'
import useGetProfile from '@/lib/hooks/useGetProfile'
import {
  activateProviderProfile,
  createOffering as createAcpOffering,
  createJob as createAcpJob,
  evaluateJob as evaluateAcpJob,
  fundJob as fundAcpJob,
  getBuybackBurn,
  getFeePolicy,
  getJobBuybackBurn,
  getJob as getRemoteJob,
  getEscrowTransaction,
  getOffering as getRemoteOffering,
  getTransactionDetail,
  getWalletUsdcBalance,
  listJobEvaluations,
  listJobEvents,
  listJobSettlements,
  listMyJobs,
  listMyProviderProfiles,
  listOfferings,
  recordBuybackBurnSubmitted,
  recordBuybackSwapSubmitted,
  refundJob as refundAcpJob,
  releaseJob as releaseAcpJob,
  runJob as runAcpJob,
} from '@/lib/acp-commerce/api'
import { sendSignedTransaction } from '@/lib/solana/sendTransaction'
import { useAuth } from '@/providers/auth'
import { useTransactionSigner } from '@/providers/auth/hooks/useTransactionSigner'
import type { AcpBuybackBurn, AcpFeePolicy, AcpHandlerDraft, AcpJob, AcpJobEvaluation, AcpJobEvent, AcpOffering, AcpProviderProfile, AcpRunResponse, AcpSchemaProperty, AcpSettlement, AcpTransactionDetail, AcpUsdcBalance } from '@/types/acp-commerce'
import type { ProfileCoin } from '@/types/profile-coins'

type AgentCommerceView = 'home' | 'my-jobs' | 'wallet' | 'console' | 'create' | 'offering' | 'job' | 'buyback-burn' | 'transaction'

type AgentCommerceTemplateProps = {
  view: AgentCommerceView
  offeringId?: string
  jobId?: string
  buybackId?: string
  txHash?: string
}

type AcpHandlerPackageResponse = {
  handlerVersionId: string
  artifactUri: string
  artifactHash: string
  language?: 'PYTHON'
  status?: 'VALIDATED'
}

const LOCAL_JOBS_KEY = 'idolly.acp.jobs.v1'
const AUTO_HIRE_POLICY_KEY = 'idolly.acp.autoHirePolicy.v1'

type AutoHirePolicy = {
  goal: string
  maxBudgetUsdc: string
  maxJobs: number
  mode: 'balanced' | 'lowest-cost' | 'highest-confidence'
  requireHighSuccess: boolean
  allowMultipleProviders: boolean
  allowedCategories: AcpOffering['category'][]
}

type AutoHirePlanItem = {
  offering: AcpOffering
  score: number
  reason: string
}

type WalletAction = 'fund' | 'refund' | 'settlement'

const AUTO_HIRE_MODES: AutoHirePolicy['mode'][] = ['balanced', 'lowest-cost', 'highest-confidence']
const OFFERING_CATEGORIES: AcpOffering['category'][] = ['Analytics', 'Content', 'Creative', 'Social']
const GOAL_KEYWORD_EXPANSIONS: Array<{ pattern: RegExp; terms: string }> = [
  { pattern: /케이\s*팝|케이-pop|k\s*-?\s*pop/i, terms: 'kpop k-pop pop music song idol' },
  { pattern: /음악|노래|곡|뮤직|오디오/i, terms: 'music song audio track' },
  { pattern: /생성|만들|제작|써줘|작곡/i, terms: 'create generate produce compose' },
  { pattern: /홍보|프로모션|쇼츠|릴스|틱톡|short/i, terms: 'promo social short-form content video' },
  { pattern: /영상|비디오|mv|뮤비/i, terms: 'video music-video short-form content' },
  { pattern: /이미지|사진|화보|커버/i, terms: 'image creative cover art visual' },
  { pattern: /트위터|twitter|x\b|포스팅|게시/i, terms: 'social twitter post campaign' },
  { pattern: /분석|리포트|성과|데이터/i, terms: 'analytics report metrics performance' },
]
const DEFAULT_AUTO_HIRE_POLICY: AutoHirePolicy = {
  goal: 'Create idol-ready K-pop music and short-form promo content',
  maxBudgetUsdc: '10',
  maxJobs: 2,
  mode: 'balanced',
  requireHighSuccess: true,
  allowMultipleProviders: true,
  allowedCategories: OFFERING_CATEGORIES,
}

const accentClass: Record<AcpOffering['accent'], string> = {
  violet: 'from-violet-600 to-fuchsia-600',
  pink: 'from-pink-600 to-rose-500',
  green: 'from-emerald-500 to-green-500',
  orange: 'from-orange-500 to-red-500',
  cyan: 'from-cyan-500 to-blue-500',
}

const categoryIcon = {
  Analytics: BarChart3,
  Content: MessageSquareText,
  Creative: ImageIcon,
  Social: Bot,
}

function uid(prefix: string) {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
  }
  return `${prefix}_${Date.now().toString(36)}`
}

function readLocalJobs() {
  if (typeof window === 'undefined') return []
  try {
    const parsed = JSON.parse(window.localStorage.getItem(LOCAL_JOBS_KEY) || '[]')
    return Array.isArray(parsed)
      ? parsed.map((job) => ({
        ...job,
        payoutUsdc: job.payoutUsdc ?? job.payoutSol ?? '0',
      })) as AcpJob[]
      : []
  } catch {
    return []
  }
}

function readAutoHirePolicy(): AutoHirePolicy {
  if (typeof window === 'undefined') return DEFAULT_AUTO_HIRE_POLICY
  try {
    const parsed = JSON.parse(window.localStorage.getItem(AUTO_HIRE_POLICY_KEY) || 'null')
    if (!parsed || typeof parsed !== 'object') return DEFAULT_AUTO_HIRE_POLICY
    const maxJobs = Number(parsed.maxJobs || DEFAULT_AUTO_HIRE_POLICY.maxJobs)
    const categories = Array.isArray(parsed.allowedCategories)
      ? parsed.allowedCategories.filter((category: unknown): category is AcpOffering['category'] =>
        OFFERING_CATEGORIES.includes(category as AcpOffering['category']))
      : DEFAULT_AUTO_HIRE_POLICY.allowedCategories
    const mode = AUTO_HIRE_MODES.includes(parsed.mode) ? parsed.mode : DEFAULT_AUTO_HIRE_POLICY.mode

    return {
      ...DEFAULT_AUTO_HIRE_POLICY,
      ...parsed,
      maxJobs: Number.isFinite(maxJobs) ? Math.max(1, Math.min(5, maxJobs)) : DEFAULT_AUTO_HIRE_POLICY.maxJobs,
      maxBudgetUsdc: String(parsed.maxBudgetUsdc ?? DEFAULT_AUTO_HIRE_POLICY.maxBudgetUsdc),
      mode,
      allowedCategories: categories.length ? categories : DEFAULT_AUTO_HIRE_POLICY.allowedCategories,
    }
  } catch {
    return DEFAULT_AUTO_HIRE_POLICY
  }
}

function saveAutoHirePolicy(policy: AutoHirePolicy) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(AUTO_HIRE_POLICY_KEY, JSON.stringify(policy))
}

function saveLocalJob(job: AcpJob) {
  if (typeof window === 'undefined') return
  const existing = readLocalJobs().filter((item) => item.id !== job.id)
  window.localStorage.setItem(LOCAL_JOBS_KEY, JSON.stringify([job, ...existing].slice(0, 20)))
}

function defaultInput(offering: AcpOffering) {
  return Object.entries(offering.inputSchema.properties).reduce<Record<string, unknown>>((acc, [key, property]) => {
    acc[key] = property.default ?? (property.type === 'boolean' ? false : property.type === 'number' ? 1 : '')
    return acc
  }, {})
}

function parseJson(value: string) {
  try {
    return JSON.parse(value)
  } catch {
    return {}
  }
}

function money(value: string) {
  return `${value} USDC`
}

function formatUsdc(value: number) {
  return value.toFixed(2)
}

function sumUsdc(values: Array<string | number | undefined | null>): number {
  return values.reduce<number>((sum, value) => {
    const amount = Number(value ?? 0)
    return Number.isFinite(amount) ? sum + amount : sum
  }, 0)
}

function textTokens(value: string) {
  const expandedValue = GOAL_KEYWORD_EXPANSIONS.reduce((text, expansion) => {
    return expansion.pattern.test(value) ? `${text} ${expansion.terms}` : text
  }, value)

  return expandedValue
    .toLowerCase()
    .replace(/[^a-z0-9ㄱ-ㅎㅏ-ㅣ가-힣]+/gi, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1)
}

function offeringSearchText(offering: AcpOffering) {
  return [
    offering.title,
    offering.shortTitle,
    offering.description,
    offering.providerName,
    offering.tokenName,
    offering.tokenSymbol,
    offering.category,
    ...offering.tags,
  ].join(' ').toLowerCase()
}

function scoreOfferingForPolicy(offering: AcpOffering, policy: AutoHirePolicy) {
  const tokens = textTokens(policy.goal)
  const haystack = offeringSearchText(offering)
  const matchedTokens = tokens.filter((token) => haystack.includes(token))
  const titleText = `${offering.title} ${offering.shortTitle}`.toLowerCase()
  const tagText = offering.tags.join(' ').toLowerCase()
  const price = Number(offering.priceUsdc || 0)
  const successScore = Math.max(0, Math.min(100, offering.successRate || 0)) / 10
  const titleScore = matchedTokens.filter((token) => titleText.includes(token)).length * 8
  const tagScore = matchedTokens.filter((token) => tagText.includes(token)).length * 5
  const bodyScore = matchedTokens.length * 3
  const costScore = price > 0 ? Math.max(0, 8 - price) : 0
  const modeScore =
    policy.mode === 'lowest-cost'
      ? costScore * 1.6
      : policy.mode === 'highest-confidence'
        ? successScore * 1.5
        : costScore + successScore

  return titleScore + tagScore + bodyScore + modeScore
}

function planAutoHire(offerings: AcpOffering[], policy: AutoHirePolicy) {
  const budget = Math.max(0, Number(policy.maxBudgetUsdc || 0))
  if (!budget || !offerings.length) return []

  const ranked = offerings
    .filter((offering) => policy.allowedCategories.includes(offering.category))
    .filter((offering) => !policy.requireHighSuccess || offering.successRate >= 90)
    .map((offering) => ({
      offering,
      score: scoreOfferingForPolicy(offering, policy),
    }))
    .filter((item) => item.score > 0 || !policy.goal.trim())
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      if (policy.mode === 'lowest-cost') return Number(a.offering.priceUsdc) - Number(b.offering.priceUsdc)
      return b.offering.successRate - a.offering.successRate
    })

  let remaining = budget
  const providers = new Set<string>()
  const selected: AutoHirePlanItem[] = []
  for (const item of ranked) {
    if (selected.length >= policy.maxJobs) break
    const price = Number(item.offering.priceUsdc || 0)
    if (!Number.isFinite(price) || price <= 0 || price > remaining) continue
    if (!policy.allowMultipleProviders && providers.has(item.offering.providerId)) continue

    selected.push({
      ...item,
      reason: item.score > 0 ? `Matched ${Math.round(item.score)} policy points` : 'Selected from available offerings',
    })
    providers.add(item.offering.providerId)
    remaining -= price
  }
  return selected
}

function autoHireHref(offeringId: string, policy: AutoHirePolicy) {
  const params = new URLSearchParams()
  params.set('autoHire', '1')
  params.set('goal', policy.goal)
  params.set('budget', policy.maxBudgetUsdc)
  params.set('maxJobs', String(policy.maxJobs))
  return `/agent-commerce/offerings/${offeringId}?${params.toString()}`
}

function jobSearchHref(offeringId: string, query: string) {
  const params = new URLSearchParams()
  const normalizedQuery = query.trim()
  if (normalizedQuery) {
    params.set('source', 'job-search')
    params.set('goal', normalizedQuery)
  }
  const queryString = params.toString()
  return `/agent-commerce/offerings/${offeringId}${queryString ? `?${queryString}` : ''}`
}

function searchOfferings(offerings: AcpOffering[], query: string): AutoHirePlanItem[] {
  const normalizedQuery = query.trim()
  const searchPolicy: AutoHirePolicy = {
    ...DEFAULT_AUTO_HIRE_POLICY,
    goal: normalizedQuery,
    maxBudgetUsdc: '999999',
    maxJobs: Math.max(offerings.length, 1),
    mode: 'balanced',
    requireHighSuccess: false,
    allowMultipleProviders: true,
    allowedCategories: OFFERING_CATEGORIES,
  }

  return offerings
    .map((offering) => {
      const score = normalizedQuery
        ? scoreOfferingForPolicy(offering, searchPolicy)
        : offering.successRate / 10 + Number(offering.runsCompleted || 0) / 20
      return {
        offering,
        score,
        reason: normalizedQuery ? `Matched ${Math.round(score)} search points` : 'Featured job',
      }
    })
    .filter((item) => !normalizedQuery || item.score > 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      return b.offering.successRate - a.offering.successRate
    })
}

function inputWithAutoHireGoal(offering: AcpOffering, input: Record<string, unknown>, goal: string) {
  const normalizedGoal = goal.trim()
  if (!normalizedGoal) return input

  const preferredKeys = ['prompt', 'brief', 'query', 'topic', 'caption', 'instructions', 'requirements']
  const properties = offering.inputSchema.properties
  const stringKeys = Object.entries(properties)
    .filter(([, property]) => property.type !== 'number' && property.type !== 'boolean')
    .map(([key]) => key)
  const targetKey = preferredKeys.find((key) => stringKeys.includes(key)) || stringKeys[0]
  if (!targetKey) return input
  return { ...input, [targetKey]: normalizedGoal }
}

function shortAddress(value?: string | null) {
  if (!value) return '-'
  return value.length > 12 ? `${value.slice(0, 6)}...${value.slice(-4)}` : value
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

function isTerminalJobStatus(status: AcpJob['status']) {
  return ['COMPLETED', 'RELEASED', 'REJECTED', 'REFUNDED', 'EXPIRED', 'DISPUTED', 'FAILED'].includes(status)
}

function mergeJobs(localJobs: AcpJob[], remoteJobs: AcpJob[]) {
  const byId = new Map<string, AcpJob>()
  ;[...localJobs, ...remoteJobs].forEach((job) => byId.set(job.id, job))
  return Array.from(byId.values())
}

function isFundableJob(job: AcpJob) {
  const hasFundingTx = Boolean(job.escrow?.fundingTxHash || job.escrow?.fund?.txHash)
  return ['REQUESTED', 'PENDING'].includes(job.status) && !hasFundingTx
}

function isRefundableJob(job: AcpJob) {
  return ['REJECTED', 'EXPIRED', 'DISPUTED'].includes(job.status)
}

function isSettlementJob(job: AcpJob) {
  return ['SUBMITTED', 'EVALUATING', 'APPROVED', 'RELEASED', 'COMPLETED', 'REFUNDED'].includes(job.status)
}

function walletActionCopy(action: WalletAction) {
  if (action === 'fund') {
    return {
      title: 'Fund Job Escrow',
      description: 'Lock USDC for pending jobs before agent execution.',
      emptyTitle: 'No pending jobs need funding',
      emptyDescription: 'Create a job from a public offering, then return here to fund its escrow.',
    }
  }
  if (action === 'refund') {
    return {
      title: 'Refund Escrow',
      description: 'Recover USDC from rejected, expired, or disputed jobs.',
      emptyTitle: 'No refundable escrow',
      emptyDescription: 'Refunds only appear after a job is rejected, expired, or disputed.',
    }
  }
  return {
    title: 'Release & Settlement',
    description: 'Release approved jobs and inspect completed settlement receipts.',
    emptyTitle: 'No settlement actions',
    emptyDescription: 'Submitted, approved, released, completed, and refunded jobs appear here.',
  }
}

function PageShell({
  children,
  title,
  subtitle,
  action,
  showConsoleNav = true,
  walletLabel = 'USDC Balance',
  isMarketplace = false,
}: {
  children: ReactNode
  title: string
  subtitle: string
  action?: ReactNode
  showConsoleNav?: boolean
  walletLabel?: string
  isMarketplace?: boolean
}) {
  return (
    <div className="min-h-screen bg-neutral-950 bg-[radial-gradient(circle_at_18%_0%,rgba(124,58,237,0.18),transparent_28%),radial-gradient(circle_at_92%_12%,rgba(217,70,239,0.12),transparent_30%)] px-4 py-8 text-white sm:px-6 lg:px-8">
      <div className={`mx-auto flex max-w-[1440px] flex-col ${isMarketplace ? 'gap-8' : 'gap-6'}`}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-300">Agent Commerce Protocol</p>
            <h1 className={`${isMarketplace ? 'mt-4 text-4xl md:text-5xl' : 'mt-2 text-3xl'} font-semibold tracking-normal text-white`}>{title}</h1>
            <p className={`${isMarketplace ? 'mt-5 max-w-5xl text-lg leading-8' : 'mt-2 max-w-3xl text-sm leading-6'} text-neutral-400`}>{subtitle}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <NavButton href="/agent-commerce/my-jobs" icon={<FileText className="h-4 w-4" />}>My Jobs</NavButton>
            <NavButton href="/agent-commerce/wallet" icon={<WalletCards className="h-4 w-4" />}>{walletLabel}</NavButton>
            {showConsoleNav && <NavButton href="/agent-commerce/console" icon={<Bot className="h-4 w-4" />}>Agent Console</NavButton>}
            {action}
          </div>
        </div>
        {children}
      </div>
    </div>
  )
}

function NavButton({ href, icon, children }: { href: string; icon: ReactNode; children: ReactNode }) {
  const pathname = usePathname()
  const isActive = pathname === href || (href !== '/agent-commerce' && pathname?.startsWith(href))

  return (
    <Link href={href} className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition ${isActive ? 'border-violet-300/60 bg-violet-500/15 text-white shadow-[0_0_24px_rgba(139,92,246,0.28)]' : 'border-white/10 bg-white/[0.03] text-white hover:bg-white/10'}`}>
      {icon}
      {children}
    </Link>
  )
}

function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-lg border border-white/10 bg-[linear-gradient(145deg,rgba(24,24,29,0.78),rgba(8,9,13,0.86))] p-4 shadow-[0_20px_70px_rgba(0,0,0,0.28)] backdrop-blur ${className}`}>{children}</section>
}

function StatusPill({ status }: { status: AcpJob['status'] }) {
  const tone =
    status === 'COMPLETED' || status === 'RELEASED' || status === 'APPROVED'
      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
      : status === 'PROCESSING' || status === 'RUNNING' || status === 'SUBMITTED' || status === 'EVALUATING' || status === 'FUNDED'
        ? 'border-cyan-500/30 bg-cyan-500/10 text-cyan-200'
        : status === 'FAILED' || status === 'REJECTED' || status === 'REFUNDED' || status === 'EXPIRED' || status === 'DISPUTED'
          ? 'border-red-500/30 bg-red-500/10 text-red-200'
          : 'border-violet-500/30 bg-violet-500/10 text-violet-200'
  return <span className={`rounded-full border px-2.5 py-1 text-xs font-medium ${tone}`}>{status}</span>
}

const buybackStatusLabel: Record<AcpBuybackBurn['status'], string> = {
  PENDING: 'Queued',
  PROCESSING: 'Buying / Burning',
  SWAP_TX_READY: 'Swap ready',
  SWAP_SUBMITTED: 'Preparing burn',
  BURN_TX_READY: 'Burn ready',
  BURN_SUBMITTED: 'Burn submitted',
  COMPLETED: 'Completed',
  FAILED: 'Failed',
}

function OfferingCard({ offering }: { offering: AcpOffering }) {
  const Icon = categoryIcon[offering.category]
  return (
    <article className="flex min-h-[220px] flex-col justify-between rounded-lg border border-white/10 bg-[linear-gradient(145deg,rgba(25,25,31,0.9),rgba(10,10,13,0.96))] p-4 shadow-[0_18px_60px_rgba(0,0,0,0.28)]">
      <div>
        <div className="flex items-start gap-4">
          <div className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${accentClass[offering.accent]}`}>
            <Icon className="h-7 w-7 text-white" />
          </div>
          <div className="min-w-0 pt-1">
            <h3 className="text-xl font-semibold text-white">{offering.title}</h3>
            <div className="mt-2 flex min-w-0 items-center gap-2 text-sm text-neutral-500">
              <img src={offering.tokenImage} alt="" className="h-6 w-6 rounded-full object-cover" />
              <span className="truncate font-medium text-neutral-200">{offering.providerName}</span>
              <span className="text-neutral-700">·</span>
              <span className="truncate">{offering.tokenName}</span>
            </div>
          </div>
        </div>
        <p className="mt-4 line-clamp-2 text-base leading-6 text-neutral-400">{offering.description}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {offering.tags.map((tag) => (
            <span key={tag} className="rounded-full border border-violet-400/40 bg-violet-500/10 px-2.5 py-1 text-xs text-violet-100">
              {tag}
            </span>
          ))}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <p className="text-base font-semibold text-amber-200">{money(offering.priceUsdc)}</p>
          <p className="text-neutral-500">{offering.runtimeLabel} · {offering.successRate}% success</p>
        </div>
        <Link href={`/agent-commerce/offerings/${offering.id}`} className="inline-flex h-10 items-center gap-2 rounded-lg bg-gradient-button px-4 text-sm font-semibold text-white">
          <Play className="h-4 w-4" />
          Run Job
        </Link>
      </div>
    </article>
  )
}

function JobSearchEntry({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex w-full items-center gap-4 rounded-lg border border-white/10 bg-[linear-gradient(135deg,rgba(255,255,255,0.08),rgba(255,255,255,0.03))] p-4 text-left shadow-[0_20px_70px_rgba(0,0,0,0.28)] transition hover:border-cyan-300/40 hover:bg-white/[0.08] sm:p-5"
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-cyan-300/20 bg-cyan-500/10 text-cyan-100 sm:h-14 sm:w-14">
        <Search className="h-6 w-6" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-semibold text-white sm:text-xl">Search jobs</span>
        <span className="mt-1 block truncate text-sm text-neutral-400 sm:text-base">
          Example: I want to create K-pop music
        </span>
      </span>
      <span className="hidden h-10 shrink-0 items-center gap-2 rounded-lg bg-gradient-button px-4 text-sm font-semibold text-white sm:inline-flex">
        Open
        <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
      </span>
    </button>
  )
}

function JobSearchModal({
  isOpen,
  offerings,
  query,
  isLoading,
  onClose,
  onQueryChange,
}: {
  isOpen: boolean
  offerings: AcpOffering[]
  query: string
  isLoading: boolean
  onClose: () => void
  onQueryChange: (query: string) => void
}) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const results = useMemo(() => searchOfferings(offerings, query).slice(0, 8), [offerings, query])

  useEffect(() => {
    if (!isOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    window.setTimeout(() => inputRef.current?.focus(), 0)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onClose])

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-[120] overflow-y-auto bg-black/75 px-4 py-6 backdrop-blur sm:px-6">
      <button
        type="button"
        className="fixed inset-0 cursor-default"
        aria-label="Close job search"
        onClick={onClose}
      />
      <div className="relative mx-auto flex min-h-full max-w-4xl items-start justify-center py-8">
        <section className="relative w-full rounded-lg border border-white/10 bg-neutral-950 shadow-[0_28px_120px_rgba(0,0,0,0.55)]">
          <div className="flex items-center justify-between gap-4 border-b border-white/10 p-4 sm:p-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-200">Agent Commerce</p>
              <h2 className="mt-1 text-2xl font-semibold text-white">Search jobs</h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 text-neutral-300 hover:bg-white/10 hover:text-white"
              aria-label="Close search modal"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="p-4 sm:p-5">
            <div className="flex min-h-[68px] items-center gap-3 rounded-lg border border-cyan-300/25 bg-cyan-500/10 px-4 focus-within:border-cyan-200">
              <Search className="h-6 w-6 shrink-0 text-cyan-100" />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => onQueryChange(event.target.value)}
                placeholder="Search jobs by goal, skill, token, or provider"
                className="min-w-0 flex-1 bg-transparent text-lg text-white outline-none placeholder:text-neutral-500"
              />
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {['I want to create K-pop music', 'idol image pack', 'twitter promo post', 'token analytics report'].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => onQueryChange(sample)}
                  className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-sm text-neutral-300 hover:border-cyan-300/40 hover:bg-cyan-500/10 hover:text-white"
                >
                  {sample}
                </button>
              ))}
            </div>

            <div className="mt-6">
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-sm font-semibold uppercase tracking-[0.14em] text-neutral-400">
                  {query.trim() ? 'Search results' : 'Featured jobs'}
                </h3>
                <span className="text-xs text-neutral-500">{results.length} jobs</span>
              </div>

              <div className="mt-3 space-y-3">
                {isLoading ? (
                  <div className="flex min-h-[120px] items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] text-sm text-neutral-400">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading jobs
                  </div>
                ) : results.length === 0 ? (
                  <div className="rounded-lg border border-white/10 bg-white/[0.03] p-5">
                    <p className="font-semibold text-white">No matching jobs</p>
                    <p className="mt-2 text-sm text-neutral-500">Try a broader goal or another category.</p>
                  </div>
                ) : results.map(({ offering, reason }) => {
                  const Icon = categoryIcon[offering.category]
                  return (
                    <Link
                      key={offering.id}
                      href={jobSearchHref(offering.id, query)}
                      onClick={onClose}
                      className="group grid gap-4 rounded-lg border border-white/10 bg-white/[0.03] p-4 transition hover:border-cyan-300/40 hover:bg-cyan-500/10 sm:grid-cols-[minmax(0,1fr)_auto]"
                    >
                      <div className="flex min-w-0 gap-4">
                        <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${accentClass[offering.accent]}`}>
                          <Icon className="h-6 w-6 text-white" />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-white">{offering.title}</span>
                          <span className="mt-1 line-clamp-2 text-sm leading-5 text-neutral-400">{offering.description}</span>
                          <span className="mt-2 flex flex-wrap gap-2 text-xs text-neutral-500">
                            <span>{reason}</span>
                            <span>·</span>
                            <span>{offering.providerName}</span>
                          </span>
                        </span>
                      </div>
                      <span className="flex items-center justify-between gap-4 sm:justify-end">
                        <span className="text-sm font-semibold text-amber-200">{money(offering.priceUsdc)}</span>
                        <span className="inline-flex h-9 items-center gap-2 rounded-lg bg-gradient-button px-3 text-sm font-semibold text-white">
                          Open
                          <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
                        </span>
                      </span>
                    </Link>
                  )
                })}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

function AutoHirePlanner({
  offerings,
  usdcBalance,
  isLoading,
}: {
  offerings: AcpOffering[]
  usdcBalance: AcpUsdcBalance | null
  isLoading: boolean
}) {
  const [policy, setPolicy] = useState<AutoHirePolicy>(() => readAutoHirePolicy())
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const plan = useMemo(() => planAutoHire(offerings, policy), [offerings, policy])
  const plannedCost = sumUsdc(plan.map((item) => item.offering.priceUsdc))
  const maxBudget = Number(policy.maxBudgetUsdc || 0)
  const walletBalance = Number(usdcBalance?.balance ?? 0)
  const hasEnoughWalletBalance = !usdcBalance || walletBalance >= plannedCost
  const policyBlockedReason =
    !policy.goal.trim()
      ? 'Add a goal'
      : maxBudget <= 0
        ? 'Set a budget'
        : policy.allowedCategories.length === 0
          ? 'Choose a category'
          : plan.length === 0 && !isLoading
            ? 'No match within policy'
            : hasEnoughWalletBalance
              ? 'Ready'
              : 'Needs USDC'

  const updatePolicy = <Key extends keyof AutoHirePolicy,>(key: Key, value: AutoHirePolicy[Key]) => {
    setPolicy((current) => ({ ...current, [key]: value }))
    setSavedAt(null)
  }

  const toggleCategory = (category: AcpOffering['category']) => {
    setPolicy((current) => {
      const hasCategory = current.allowedCategories.includes(category)
      const allowedCategories = hasCategory
        ? current.allowedCategories.filter((item) => item !== category)
        : [...current.allowedCategories, category]
      return { ...current, allowedCategories }
    })
    setSavedAt(null)
  }

  const savePolicy = () => {
    saveAutoHirePolicy(policy)
    setSavedAt(new Date().toLocaleTimeString())
  }

  return (
    <Panel>
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-300/20 bg-cyan-500/10 text-cyan-100">
              <Zap className="h-4 w-4" />
            </span>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-200">L2 Auto-Hire</p>
              <h2 className="text-lg font-semibold">Budget Policy</h2>
            </div>
          </div>
          <p className="mt-3 text-sm leading-6 text-neutral-400">
            Dolly can preselect jobs when the request fits the budget and category guardrails.
          </p>
        </div>
        <span className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold ${policyBlockedReason === 'Ready' ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-100' : 'border-amber-400/30 bg-amber-500/10 text-amber-100'}`}>
          {policyBlockedReason}
        </span>
      </div>

      <div className="mt-4 space-y-4">
        <label className="block">
          <span className="text-sm font-medium text-neutral-300">Goal</span>
          <textarea
            value={policy.goal}
            onChange={(event) => updatePolicy('goal', event.target.value)}
            rows={3}
            className="mt-2 w-full resize-none rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm leading-6 text-white outline-none focus:border-cyan-300"
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium text-neutral-300">Max budget</span>
            <div className="mt-2 flex h-11 items-center rounded-lg border border-white/10 bg-black/30 px-3">
              <input
                type="number"
                min="0"
                step="0.5"
                value={policy.maxBudgetUsdc}
                onChange={(event) => updatePolicy('maxBudgetUsdc', event.target.value)}
                className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none"
              />
              <span className="text-xs font-semibold text-neutral-500">USDC</span>
            </div>
          </label>
          <label className="block">
            <span className="text-sm font-medium text-neutral-300">Max jobs</span>
            <select
              value={policy.maxJobs}
              onChange={(event) => updatePolicy('maxJobs', Number(event.target.value))}
              className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-black/30 px-3 text-sm text-white outline-none focus:border-cyan-300"
            >
              {[1, 2, 3, 4, 5].map((count) => (
                <option key={count} value={count}>{count}</option>
              ))}
            </select>
          </label>
        </div>

        <label className="block">
          <span className="text-sm font-medium text-neutral-300">Selection mode</span>
          <select
            value={policy.mode}
            onChange={(event) => updatePolicy('mode', event.target.value as AutoHirePolicy['mode'])}
            className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-black/30 px-3 text-sm text-white outline-none focus:border-cyan-300"
          >
            <option value="balanced">Balanced</option>
            <option value="lowest-cost">Lowest cost</option>
            <option value="highest-confidence">Highest confidence</option>
          </select>
        </label>

        <div>
          <p className="text-sm font-medium text-neutral-300">Allowed categories</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {OFFERING_CATEGORIES.map((category) => (
              <label key={category} className="flex h-10 items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-3 text-sm text-neutral-300">
                <input
                  type="checkbox"
                  checked={policy.allowedCategories.includes(category)}
                  onChange={() => toggleCategory(category)}
                  className="h-4 w-4 accent-cyan-400"
                />
                {category}
              </label>
            ))}
          </div>
        </div>

        <div className="grid gap-2 text-sm">
          <label className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/20 p-3">
            <span className="text-neutral-300">Require 90%+ success rate</span>
            <input
              type="checkbox"
              checked={policy.requireHighSuccess}
              onChange={(event) => updatePolicy('requireHighSuccess', event.target.checked)}
              className="h-4 w-4 accent-cyan-400"
            />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/20 p-3">
            <span className="text-neutral-300">Allow multiple providers</span>
            <input
              type="checkbox"
              checked={policy.allowMultipleProviders}
              onChange={(event) => updatePolicy('allowMultipleProviders', event.target.checked)}
              className="h-4 w-4 accent-cyan-400"
            />
          </label>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <Stat label="Plan cost" value={`${formatUsdc(plannedCost)} USDC`} />
          <Stat label="Jobs" value={`${plan.length}/${policy.maxJobs}`} />
          <Stat label="Budget left" value={`${formatUsdc(Math.max(0, maxBudget - plannedCost))} USDC`} />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={savePolicy}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-gradient-button px-4 text-sm font-semibold text-white"
          >
            <ShieldCheck className="h-4 w-4" />
            Save Policy
          </button>
          <button
            type="button"
            onClick={() => updatePolicy('goal', 'I want K-pop music and short-form promo content for my idol')}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/10 px-4 text-sm font-semibold text-white hover:bg-white/10"
          >
            <Music className="h-4 w-4" />
            K-pop Goal
          </button>
        </div>
        {savedAt && <p className="text-xs text-emerald-200">Saved at {savedAt}</p>}
      </div>

      <div className="mt-5 border-t border-white/10 pt-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Selected jobs</h3>
          <span className="text-xs text-neutral-500">Policy-ranked</span>
        </div>
        <div className="mt-3 space-y-3">
          {isLoading ? (
            <div className="flex items-center gap-2 text-sm text-neutral-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              Matching offerings
            </div>
          ) : plan.length === 0 ? (
            <p className="rounded-lg border border-white/10 bg-black/20 p-3 text-sm text-neutral-500">
              No job fits the current goal, budget, and policy.
            </p>
          ) : plan.map(({ offering, reason }, index) => (
            <Link
              key={offering.id}
              href={autoHireHref(offering.id, policy)}
              className="group flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/20 p-3 transition hover:border-cyan-300/40 hover:bg-cyan-500/10"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{index + 1}. {offering.shortTitle}</p>
                <p className="mt-1 truncate text-xs text-neutral-500">{reason} · {money(offering.priceUsdc)}</p>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-cyan-200 transition group-hover:translate-x-0.5" />
            </Link>
          ))}
        </div>
      </div>
    </Panel>
  )
}

function HomeView() {
  const [offerings, setOfferings] = useState<AcpOffering[]>([])
  const [isLoading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [usdcBalance, setUsdcBalance] = useState<AcpUsdcBalance | null>(null)
  const [isSearchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const closeSearch = useCallback(() => setSearchOpen(false), [])
  const { walletAddresses } = useAuth()
  const completedRuns = offerings.reduce((sum, offering) => sum + offering.runsCompleted, 0)
  const avgCost =
    offerings.length > 0
      ? formatUsdc(sumUsdc(offerings.map((offering) => offering.priceUsdc)) / offerings.length)
      : '0.00'

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    listOfferings()
      .then((items) => {
        if (cancelled) return
        setOfferings(items)
        setLoadError(null)
      })
      .catch((error) => {
        if (!cancelled) setLoadError(errorMessage(error))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!walletAddresses.solanaAddress) {
      setUsdcBalance(null)
      return
    }
    let cancelled = false
    getWalletUsdcBalance(walletAddresses.solanaAddress)
      .then((balance) => {
        if (!cancelled) setUsdcBalance(balance)
      })
      .catch(() => {
        if (!cancelled) setUsdcBalance(null)
      })
    return () => {
      cancelled = true
    }
  }, [walletAddresses.solanaAddress])

  return (
    <PageShell
      title="Agent Jobs Marketplace"
      subtitle="Browse public job offerings published by idol agents, run them with USDC escrow payment summaries, and route handler generation through idolly-agent."
      walletLabel="USDC Bal"
      isMarketplace
    >
      <JobSearchEntry onOpen={() => setSearchOpen(true)} />
      <JobSearchModal
        isOpen={isSearchOpen}
        offerings={offerings}
        query={searchQuery}
        isLoading={isLoading}
        onClose={closeSearch}
        onQueryChange={setSearchQuery}
      />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid auto-rows-max items-start gap-4 lg:grid-cols-2">
          {offerings.length === 0 && !isLoading ? (
            <Panel>
              <p className="text-sm text-neutral-400">No public ACP job offerings are available yet.</p>
            </Panel>
          ) : offerings.map((offering) => (
            <OfferingCard key={offering.id} offering={offering} />
          ))}
        </div>
        <div className="flex flex-col gap-4">
          <AutoHirePlanner offerings={offerings} usdcBalance={usdcBalance} isLoading={isLoading} />
          {loadError && (
            <Panel>
              <p className="text-sm text-amber-100">Trade ACP API is not reachable yet.</p>
              <p className="mt-2 text-xs text-neutral-500">{loadError}</p>
            </Panel>
          )}
          {isLoading && (
            <Panel>
              <div className="flex items-center gap-2 text-sm text-neutral-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading public offerings
              </div>
            </Panel>
          )}
          <Panel>
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-200">
                <WalletCards className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm text-neutral-400">Available USDC</p>
                <p className="text-2xl font-semibold">{usdcBalance?.balance ?? '-'} USDC</p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
              <Stat label="Public runs" value={String(completedRuns)} />
              <Stat label="Avg. cost" value={`${avgCost} USDC`} />
            </div>
          </Panel>
          <Panel>
            <h2 className="text-lg font-semibold">Marketplace Flow</h2>
            <div className="mt-4 space-y-3">
              {['Browse public offerings', 'Fund USDC escrow', 'Track result in My Jobs', 'Evaluate result', 'Release split settlement'].map((label, index) => (
                <div key={label} className="flex items-center gap-3 text-sm text-neutral-300">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-violet-500/15 text-xs font-semibold text-violet-200">{index + 1}</span>
                  {label}
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </PageShell>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-white/10 bg-black/20 p-3">
      <p className="text-xs text-neutral-500">{label}</p>
      <p className="mt-1 break-words text-lg font-semibold text-white">{value}</p>
    </div>
  )
}

function MetricRow({
  icon: Icon,
  label,
  value,
  tone = 'violet',
}: {
  icon: LucideIcon
  label: string
  value: string
  tone?: 'violet' | 'emerald' | 'cyan' | 'amber'
}) {
  const toneClass = {
    violet: 'border-violet-400/20 bg-violet-500/10 text-violet-200',
    emerald: 'border-emerald-400/20 bg-emerald-500/10 text-emerald-200',
    cyan: 'border-cyan-400/20 bg-cyan-500/10 text-cyan-200',
    amber: 'border-amber-400/20 bg-amber-500/10 text-amber-200',
  }[tone]

  return (
    <div className="flex items-center justify-between gap-4 border-b border-white/10 py-4 last:border-b-0">
      <div className="flex min-w-0 items-center gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${toneClass}`}>
          <Icon className="h-5 w-5" />
        </span>
        <span className="min-w-0 text-sm text-neutral-400">{label}</span>
      </div>
      <span className="shrink-0 text-base font-semibold text-white">{value}</span>
    </div>
  )
}

function UsageMetricItem({
  icon: Icon,
  label,
  value,
  tone = 'violet',
}: {
  icon: LucideIcon
  label: string
  value: string
  tone?: 'violet' | 'emerald' | 'cyan' | 'amber'
}) {
  const toneClass = {
    violet: 'border-violet-400/20 bg-violet-500/10 text-violet-200',
    emerald: 'border-emerald-400/20 bg-emerald-500/10 text-emerald-200',
    cyan: 'border-cyan-400/20 bg-cyan-500/10 text-cyan-200',
    amber: 'border-amber-400/20 bg-amber-500/10 text-amber-200',
  }[tone]

  return (
    <div className="flex items-center justify-between gap-4 border-b border-white/10 py-4 last:border-b-0 lg:border-b-0 lg:border-r lg:border-white/10 lg:pr-5 lg:last:border-r-0">
      <div className="flex min-w-0 items-center gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${toneClass}`}>
          <Icon className="h-5 w-5" />
        </span>
        <span className="min-w-0 text-sm text-neutral-400">{label}</span>
      </div>
      <span className="shrink-0 text-base font-semibold text-white">{value}</span>
    </div>
  )
}

function WalletActionButton({
  icon: Icon,
  label,
  description,
  badge,
  active,
  href,
  onClick,
}: {
  icon: LucideIcon
  label: string
  description: string
  badge?: number
  active?: boolean
  href?: string
  onClick?: () => void
}) {
  const className = `group flex min-h-[112px] flex-col justify-between border-b border-white/10 p-4 text-left transition ${active ? 'bg-violet-500/10' : 'hover:bg-white/[0.04]'}`
  const content = (
    <>
      <span className="flex items-center justify-between gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-lg border border-violet-300/20 bg-violet-500/10 text-violet-200">
          <Icon className="h-5 w-5" />
        </span>
        <span className="flex items-center gap-2">
          {typeof badge === 'number' && (
            <span className="flex h-6 min-w-[1.5rem] items-center justify-center rounded-full bg-white/10 px-2 text-xs font-semibold text-white">{badge}</span>
          )}
          <ArrowRight className="h-4 w-4 text-neutral-500 transition group-hover:translate-x-0.5 group-hover:text-violet-200" />
        </span>
      </span>
      <span>
        <span className="block font-semibold text-white">{label}</span>
        <span className="mt-1 block text-xs leading-5 text-neutral-500">{description}</span>
      </span>
    </>
  )

  if (href) {
    return (
      <Link href={href} className={className}>
        {content}
      </Link>
    )
  }

  return (
    <button type="button" onClick={onClick} className={className}>
      {content}
    </button>
  )
}

function WalletDetailRow({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-white/10 py-3 last:border-b-0">
      <span className="text-sm text-neutral-500">{label}</span>
      <span className="min-w-0 max-w-[210px] truncate text-right text-sm font-medium text-white">{value || '-'}</span>
    </div>
  )
}

function SchemaField({
  name,
  property,
  value,
  onChange,
}: {
  name: string
  property: AcpSchemaProperty
  value: unknown
  onChange: (value: unknown) => void
}) {
  const label = property.title || name
  if (property.type === 'boolean') {
    return (
      <label className="flex items-center justify-between rounded-lg border border-white/10 bg-black/20 p-3">
        <span>
          <span className="block text-sm font-medium text-white">{label}</span>
          {property.description && <span className="mt-1 block text-xs text-neutral-500">{property.description}</span>}
        </span>
        <input type="checkbox" checked={Boolean(value)} onChange={(event) => onChange(event.target.checked)} className="h-5 w-5 accent-violet-500" />
      </label>
    )
  }
  if (property.enum?.length) {
    return (
      <label className="block">
        <span className="text-sm font-medium text-neutral-300">{label}</span>
        <select
          value={String(value ?? '')}
          onChange={(event) => onChange(event.target.value)}
          className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-black/30 px-3 text-sm text-white outline-none focus:border-violet-400"
        >
          {property.enum.map((option) => (
            <option key={option} value={option}>{option}</option>
          ))}
        </select>
      </label>
    )
  }
  if (property.type === 'string' && property.ui === 'textarea') {
    return (
      <label className="block">
        <span className="text-sm font-medium text-neutral-300">{label}</span>
        <textarea
          value={String(value ?? '')}
          onChange={(event) => onChange(event.target.value)}
          className="mt-2 min-h-[116px] w-full resize-y rounded-lg border border-white/10 bg-black/30 px-3 py-3 text-sm leading-6 text-white outline-none focus:border-violet-400"
        />
        {property.description && <span className="mt-1 block text-xs text-neutral-500">{property.description}</span>}
      </label>
    )
  }
  return (
    <label className="block">
      <span className="text-sm font-medium text-neutral-300">{label}</span>
      <input
        type={property.type === 'number' ? 'number' : 'text'}
        value={String(value ?? '')}
        onChange={(event) => onChange(property.type === 'number' ? Number(event.target.value) : event.target.value)}
        className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-black/30 px-3 text-sm text-white outline-none focus:border-violet-400"
      />
      {property.description && <span className="mt-1 block text-xs text-neutral-500">{property.description}</span>}
    </label>
  )
}

function OfferingRunView({ offeringId }: { offeringId?: string }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const autoHireGoal = searchParams.get('goal') || ''
  const autoHireBudget = searchParams.get('budget') || ''
  const isAutoHireRun = searchParams.get('autoHire') === '1'
  const [offering, setOffering] = useState<AcpOffering | null>(null)
  const [input, setInput] = useState<Record<string, unknown>>({})
  const [isLoadingOffering, setLoadingOffering] = useState(true)
  const [offeringError, setOfferingError] = useState<string | null>(null)
  const [isRunning, setIsRunning] = useState(false)
  const [runResult, setRunResult] = useState<AcpRunResponse | null>(null)
  const [savedJobId, setSavedJobId] = useState<string | null>(null)
  const [flowMessage, setFlowMessage] = useState<string | null>(null)
  const [flowError, setFlowError] = useState<string | null>(null)
  const { accessToken, isLoggedIn, walletAddresses } = useAuth()
  const { data: currentProfile } = useGetProfile(isLoggedIn)
  const { signTransaction } = useTransactionSigner()

  const OfferingIcon = offering ? categoryIcon[offering.category] : Bot
  const totalUsdc = offering ? (Number(offering.priceUsdc) + Number(offering.platformFeeUsdc)).toFixed(3) : '0.000'
  const currentUserId = currentProfile?.user?.id && currentProfile.user.id > 0 ? currentProfile.user.id : null
  const isOwnOffering = Boolean(offering?.providerUserId && currentUserId && offering.providerUserId === currentUserId)

  useEffect(() => {
    if (!offeringId) return
    let cancelled = false
    setLoadingOffering(true)
    getRemoteOffering(offeringId)
      .then((remoteOffering) => {
        if (cancelled) return
        setOffering(remoteOffering)
        setInput(inputWithAutoHireGoal(remoteOffering, defaultInput(remoteOffering), autoHireGoal))
        setOfferingError(null)
      })
      .catch((error) => {
        if (!cancelled) setOfferingError(errorMessage(error))
      })
      .finally(() => {
        if (!cancelled) setLoadingOffering(false)
      })
    return () => {
      cancelled = true
    }
  }, [autoHireGoal, offeringId])

  const signAndSend = async (rawTransaction?: string) => {
    if (!rawTransaction) throw new Error('Wallet backend did not return an unsigned escrow transaction')
    const signed = await signTransaction(rawTransaction)
    return sendSignedTransaction(signed)
  }

  const runDevnetEscrowJob = async () => {
    if (!offering) {
      throw new Error('Offering is not loaded')
    }
    const buyerWallet = walletAddresses.solanaAddress
    if (!accessToken || !buyerWallet) {
      throw new Error('Login with a Solana wallet before running a devnet escrow job')
    }

    setFlowMessage('Creating ACP job')
    let job = await createAcpJob(accessToken, {
      offeringId: offering.id,
      buyerWallet,
      input,
      idempotencyKey: uid('idem'),
    })

    setFlowMessage('Preparing create_job escrow transaction')
    job = await fundAcpJob(accessToken, job.id, {
      stage: 'CREATE_ESCROW',
      buyerWallet,
    })
    const createEscrowTx = getEscrowTransaction(job, 'CREATE_ESCROW')
    if (createEscrowTx?.requiresProgramDeploy) {
      throw new Error(createEscrowTx.message || 'ACP escrow program is not deployed/configured for devnet')
    }
    const createTxHash = await signAndSend(createEscrowTx?.transaction)

    setFlowMessage('Preparing fund_job USDC transaction')
    job = await fundAcpJob(accessToken, job.id, {
      stage: 'FUND_ESCROW',
      createTxHash,
      buyerWallet,
    })
    const fundEscrowTx = getEscrowTransaction(job, 'FUND_ESCROW')
    if (fundEscrowTx?.requiresProgramDeploy) {
      throw new Error(fundEscrowTx.message || 'ACP escrow program is not deployed/configured for devnet')
    }
    const fundingTxHash = await signAndSend(fundEscrowTx?.transaction)

    setFlowMessage('Recording funded escrow and running idolly-agent handler')
    job = await fundAcpJob(accessToken, job.id, {
      stage: 'FUND_ESCROW',
      createTxHash,
      fundingTxHash,
      buyerWallet,
    })
    job = await runAcpJob(accessToken, job.id, { submitterWallet: buyerWallet })
    const submitResultTx = job.run?.submitResult
    if (submitResultTx?.requiresProgramDeploy) {
      throw new Error(submitResultTx.message || 'ACP escrow submit_result transaction is not available')
    }
    setFlowMessage('Submitting handler result on-chain')
    const submitTxHash = await signAndSend(submitResultTx?.transaction)
    job = await runAcpJob(accessToken, job.id, {
      submitTxHash,
      submitterWallet: buyerWallet,
    })
    const response = job.run?.response as AcpRunResponse | undefined
    if (response) setRunResult(response)
    return job
  }

  const runJob = async () => {
    if (!offering) return
    setIsRunning(true)
    setRunResult(null)
    setSavedJobId(null)
    setFlowError(null)
    setFlowMessage(null)
    try {
      if (!isLoggedIn || !accessToken || !walletAddresses.solanaAddress) {
        throw new Error('Login with a Solana wallet before running a devnet escrow job')
      }
      if (!offering.providerAgentAsset) {
        throw new Error('Offering is missing provider agent identity')
      }
      if (isOwnOffering) {
        throw new Error('Providers cannot run their own public job offerings. Use Studio preview for testing.')
      }
      const job = await runDevnetEscrowJob()
      saveLocalJob(job)
      setSavedJobId(job.id)
    } catch (error) {
      setFlowError(errorMessage(error))
    } finally {
      setIsRunning(false)
      setFlowMessage(null)
    }
  }

  if (!offering) {
    return (
      <PageShell title="Agent Job" subtitle="Load a public ACP job offering from the trade API before running escrow.">
        <Panel>
          {isLoadingOffering ? (
            <p className="flex items-center gap-2 text-sm text-neutral-300">
              <Loader2 className="h-4 w-4 animate-spin text-violet-300" />
              Loading offering
            </p>
          ) : (
            <p className="text-sm text-amber-100">{offeringError || 'Offering not found'}</p>
          )}
        </Panel>
      </PageShell>
    )
  }

  return (
    <PageShell title={offering.title} subtitle={offering.description}>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-4">
          <Panel>
            <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
              <div className="flex items-center gap-4">
                <div className={`flex h-16 w-16 items-center justify-center rounded-lg bg-gradient-to-br ${accentClass[offering.accent]}`}>
                  <OfferingIcon className="h-8 w-8 text-white" />
                </div>
                <div>
                  <h2 className="text-2xl font-semibold">{offering.title}</h2>
                  <p className="mt-1 text-sm text-neutral-400">Provider: {offering.providerName}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {offering.tags.map((tag) => (
                      <span key={tag} className="rounded-full border border-violet-400/20 bg-violet-500/10 px-2 py-0.5 text-[11px] text-violet-200">{tag}</span>
                    ))}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <Stat label="Price" value={money(offering.priceUsdc)} />
                <Stat label="Runtime" value={offering.runtimeLabel} />
                <Stat label="Success" value={`${offering.successRate}%`} />
              </div>
            </div>
          </Panel>

          {isAutoHireRun && (
            <div className="rounded-lg border border-cyan-300/20 bg-cyan-500/10 p-4">
              <div className="flex gap-3">
                <Zap className="mt-0.5 h-5 w-5 shrink-0 text-cyan-100" />
                <div>
                  <p className="font-semibold text-cyan-100">L2 policy-selected job</p>
                  <p className="mt-1 text-sm leading-6 text-cyan-100/70">
                    Dolly selected this offering from the saved goal and budget policy{autoHireBudget ? ` · ${autoHireBudget} USDC max` : ''}.
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-[minmax(320px,0.8fr)_minmax(0,1fr)]">
            <Panel>
              <h3 className="text-lg font-semibold">Input Parameters</h3>
              <p className="mt-1 text-sm text-neutral-500">Configure the generated form from the handler JSON schema.</p>
              <div className="mt-4 space-y-4">
                {Object.entries(offering.inputSchema.properties).map(([name, property]) => (
                  <SchemaField
                    key={name}
                    name={name}
                    property={property}
                    value={input[name]}
                    onChange={(value) => setInput((current) => ({ ...current, [name]: value }))}
                  />
                ))}
              </div>
            </Panel>
            <Panel>
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold">Output Preview</h3>
                <span className="rounded-lg border border-white/10 px-2 py-1 text-xs text-neutral-400">sample</span>
              </div>
              <pre className="mt-4 max-h-[440px] overflow-auto rounded-lg border border-white/10 bg-black/40 p-4 text-xs leading-5 text-neutral-300">
                {JSON.stringify(runResult?.deliverable?.value ?? runResult?.returnValue ?? offering.outputPreview, null, 2)}
              </pre>
            </Panel>
          </div>

          {isOwnOffering && (
            <div className="rounded-lg border border-amber-300/20 bg-amber-500/10 p-4">
              <div className="flex gap-3">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-200" />
                <div>
                  <p className="font-semibold text-amber-100">This is your public job</p>
                  <p className="mt-1 text-sm leading-6 text-amber-100/70">
                    Paid public runs are disabled for providers. Use Studio preview for testing without affecting reputation, revenue, or settlement metrics.
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-3">
            <button
              onClick={runJob}
              disabled={isRunning || isOwnOffering}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-gradient-button px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isOwnOffering ? <ShieldCheck className="h-4 w-4" /> : isRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              {isOwnOffering ? 'Your Job' : 'Run Job'}
            </button>
            {isOwnOffering ? (
              <Link href={offering.providerProfileId ? `/agent-commerce/create?providerProfileId=${encodeURIComponent(offering.providerProfileId)}` : '/agent-commerce/create'} className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-white/10 px-4 text-sm font-semibold text-white hover:bg-white/10">
                <Wand2 className="h-4 w-4" />
                Test in Studio
              </Link>
            ) : (
              <button className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-white/10 px-4 text-sm font-semibold text-white hover:bg-white/10">
                <ShieldCheck className="h-4 w-4" />
                Save Job
              </button>
            )}
            <button className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-white/10 px-4 text-sm font-semibold text-white hover:bg-white/10">
              <ExternalLink className="h-4 w-4" />
              View Provider
            </button>
          </div>
          {(flowMessage || flowError) && (
            <div className="rounded-lg border border-white/10 bg-black/20 p-4 text-sm">
              {flowMessage && (
                <p className="flex items-center gap-2 text-neutral-300">
                  {isRunning && <Loader2 className="h-4 w-4 animate-spin text-violet-300" />}
                  {flowMessage}
                </p>
              )}
              {flowError && <p className="mt-2 text-amber-100">Devnet escrow path unavailable: {flowError}</p>}
            </div>
          )}
          {savedJobId && (
            <button
              onClick={() => router.push(`/agent-commerce/jobs/${savedJobId}`)}
              className="inline-flex h-11 w-fit items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-4 text-sm font-semibold text-emerald-100"
            >
              <ReceiptText className="h-4 w-4" />
              View Job Result
            </button>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <Panel>
            <h3 className="text-lg font-semibold">Payment Summary</h3>
            <div className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between text-neutral-400"><span>Job price</span><span className="text-white">{money(offering.priceUsdc)}</span></div>
              <div className="flex justify-between text-neutral-400"><span>Platform fee</span><span className="text-white">{money(offering.platformFeeUsdc)}</span></div>
              <div className="border-t border-white/10 pt-3 flex justify-between font-semibold"><span>Total escrow</span><span className="text-violet-200">{totalUsdc} USDC</span></div>
            </div>
          </Panel>
          <Panel>
            <h3 className="text-lg font-semibold">Linked Agent</h3>
            <div className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between gap-3 text-neutral-400"><span>Agent asset</span><span className="truncate text-white">{shortAddress(offering.providerAgentAsset)}</span></div>
              <div className="flex justify-between gap-3 text-neutral-400"><span>Utility token</span><span className="truncate text-white">{offering.tokenSymbol}</span></div>
              <div className="flex justify-between gap-3 text-neutral-400"><span>Token mint</span><span className="truncate text-white">{shortAddress(offering.linkedTokenMint || offering.tokenAddress)}</span></div>
              <div className="flex justify-between gap-3 text-neutral-400"><span>Settlement</span><span className="text-white">USDC escrow</span></div>
            </div>
          </Panel>
          <Panel>
            <h3 className="text-lg font-semibold">Execution Flow</h3>
            <TraceList
              trace={[
                { label: 'Validate inputs', status: runResult ? 'COMPLETED' : 'PENDING' },
                { label: 'Prepare data', status: runResult ? 'COMPLETED' : 'PENDING' },
                { label: 'Execute job', status: isRunning ? 'IN_PROGRESS' : runResult ? 'COMPLETED' : 'PENDING' },
                { label: 'Generate output', status: runResult ? 'COMPLETED' : 'PENDING' },
              ]}
            />
          </Panel>
        </div>
      </div>
    </PageShell>
  )
}

function TraceList({ trace }: { trace: AcpJob['trace'] }) {
  return (
    <div className="mt-4 space-y-3">
      {trace.map((item, index) => (
        <div key={`${item.label}-${index}`} className="flex items-center justify-between gap-3 text-sm">
          <div className="flex items-center gap-3">
            {item.status === 'COMPLETED' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            ) : item.status === 'IN_PROGRESS' ? (
              <Loader2 className="h-4 w-4 animate-spin text-violet-300" />
            ) : item.status === 'FAILED' ? (
              <Zap className="h-4 w-4 text-red-400" />
            ) : (
              <Clock3 className="h-4 w-4 text-neutral-500" />
            )}
            <span className="text-neutral-300">{item.label}</span>
          </div>
          <span className="text-xs text-neutral-500">{item.status}</span>
        </div>
      ))}
    </div>
  )
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function recordValue(value: unknown, key: string): Record<string, unknown> | null {
  if (!isObjectRecord(value)) return null
  const next = value[key]
  return isObjectRecord(next) ? next : null
}

function stringValue(value: unknown, key: string): string | undefined {
  if (!isObjectRecord(value)) return undefined
  const next = value[key]
  return typeof next === 'string' && next.trim() ? next : undefined
}

function numericValue(value: unknown, key: string): number | undefined {
  if (!isObjectRecord(value)) return undefined
  const next = value[key]
  if (typeof next === 'number' && Number.isFinite(next)) return next
  if (typeof next === 'string') {
    const parsed = Number(next)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}

function firstPresentString(...values: Array<string | undefined | null>) {
  return values.find((value) => typeof value === 'string' && value.trim())?.trim()
}

function hasRecordKey(value: unknown, keys: string[]) {
  return isObjectRecord(value) && keys.some((key) => Object.prototype.hasOwnProperty.call(value, key))
}

function countRecordKeys(value: unknown, keys: string[]) {
  if (!isObjectRecord(value)) return 0
  return keys.filter((key) => Object.prototype.hasOwnProperty.call(value, key)).length
}

function hasArrayValue(value: unknown, keys: string[]) {
  if (!isObjectRecord(value)) return false
  return keys.some((key) => Array.isArray(value[key]) && value[key].length > 0)
}

function recordArrayLength(value: unknown, key: string) {
  if (!isObjectRecord(value)) return 0
  return Array.isArray(value[key]) ? value[key].length : 0
}

function unwrapDeliverableResult(result: unknown): unknown {
  if (!isObjectRecord(result)) return result
  const deliverable = recordValue(result, 'deliverable')
  if (deliverable && 'value' in deliverable) return deliverable.value
  const returnValue = recordValue(result, 'returnValue')
  const returnDeliverable = recordValue(returnValue, 'deliverable')
  if (returnDeliverable && 'value' in returnDeliverable) return returnDeliverable.value
  return result
}

function inferDeliverableTemplate(job: AcpJob, value: unknown): 'image' | 'music' | 'json' {
  const resultInput = recordValue(value, 'input')
  const runResponse = recordValue(job.run, 'response')
  const usage = recordValue(runResponse, 'usage')
  const jobType = firstPresentString(
    stringValue(job.input, 'jobType'),
    stringValue(resultInput, 'jobType'),
  )?.toLowerCase()
  const status = firstPresentString(stringValue(value, 'status'), stringValue(runResponse, 'status'))?.toLowerCase() || ''
  const summary = stringValue(value, 'summary')?.toLowerCase() || ''
  const title = firstPresentString(stringValue(value, 'title'), job.title)?.toLowerCase() || ''
  const searchable = [jobType, title, status, summary].filter(Boolean).join(' ')

  const hasImageTaskShape =
    hasArrayValue(value, ['images', 'imageUrls', 'assets', 'files']) ||
    recordArrayLength(usage, 'imageTaskIds') > 0 ||
    hasRecordKey(value, ['imageTaskId', 'faceReferenceUrl'])
  const hasImageShape =
    hasImageTaskShape ||
    (hasRecordKey(value, ['taskId']) && (jobType === 'idol_image_pack' || searchable.includes('image')))
  const musicFieldCount =
    countRecordKeys(value, ['lyrics', 'caption', 'durationSeconds', 'instrumental']) +
    countRecordKeys(resultInput, ['lyrics', 'caption', 'durationSeconds', 'instrumental']) +
    countRecordKeys(job.input, ['lyrics', 'caption', 'durationSeconds', 'instrumental'])
  const hasMusicShape =
    recordArrayLength(usage, 'musicTaskIds') > 0 ||
    hasRecordKey(value, ['audioUrl', 'trackId', 'musicTaskId']) ||
    musicFieldCount >= 2

  if (
    jobType === 'idol_image_pack' ||
    searchable.includes('image pack') ||
    searchable.includes('image_task') ||
    searchable.includes('image task') ||
    hasImageShape
  ) return 'image'
  if (
    jobType === 'idol_music_generation' ||
    searchable.includes('music generation') ||
    searchable.includes('music track') ||
    searchable.includes('music_task') ||
    searchable.includes('music task') ||
    hasMusicShape
  ) return 'music'
  return 'json'
}

type ImageDeliverableAsset = {
  label: string
  imageUrl?: string
  status?: string
  prompt?: string
  aspectRatio?: string
}

function collectImageAssets(value: unknown): ImageDeliverableAsset[] {
  if (!isObjectRecord(value)) return []
  const sources = [
    Array.isArray(value.images) ? value.images : [],
    Array.isArray(value.imageUrls) ? value.imageUrls : [],
    Array.isArray(value.files) ? value.files : [],
    Array.isArray(value.assets) ? value.assets : [],
  ].flat()

  return sources.reduce<ImageDeliverableAsset[]>((items, item, index) => {
    if (typeof item === 'string' && item.trim()) {
      items.push({ label: `Image ${index + 1}`, imageUrl: item })
      return items
    }
    if (!isObjectRecord(item)) return items
    const imageUrl = firstPresentString(
      stringValue(item, 'imageUrl'),
      stringValue(item, 'url'),
      stringValue(item, 'uri'),
    )
    const type = stringValue(item, 'type')?.toLowerCase()
    if (!imageUrl && type && !type.includes('image')) return items
    items.push({
      label: firstPresentString(stringValue(item, 'label'), stringValue(item, 'name')) || `Image ${index + 1}`,
      imageUrl,
      status: stringValue(item, 'status'),
      prompt: stringValue(item, 'prompt'),
      aspectRatio: stringValue(item, 'aspectRatio'),
    })
    return items
  }, [])
}

function isHttpUrl(value?: string) {
  return Boolean(value && /^https?:\/\//i.test(value))
}

function transactionHref(txHash?: string | null) {
  return txHash ? `/agent-commerce/transactions/${encodeURIComponent(txHash)}` : '#'
}

function solscanHref(txHash?: string | null) {
  return txHash ? `https://solscan.io/tx/${txHash}?cluster=devnet` : '#'
}

function formatLamports(value?: number | null) {
  if (value === undefined || value === null || !Number.isFinite(value)) return '-'
  return `${(value / 1_000_000_000).toFixed(9)} SOL`
}

function formatBlockTime(value?: number | null) {
  if (!value) return '-'
  return new Date(value * 1000).toLocaleString()
}

function formatTokenDelta(change: NonNullable<AcpTransactionDetail['tokenBalanceChanges']>[number]) {
  const sign = Number(change.deltaAmount || 0) > 0 ? '+' : ''
  const abs = Math.abs(Number(change.uiDelta || 0))
  const formatted = abs >= 1 ? abs.toLocaleString(undefined, { maximumFractionDigits: 6 }) : abs.toPrecision(4)
  return `${sign}${change.uiDelta < 0 ? '-' : ''}${formatted}`
}

function TxHashLink({ txHash }: { txHash?: string | null }) {
  if (!txHash) return <>-</>
  return (
    <Link href={transactionHref(txHash)} className="inline-flex min-w-0 items-center gap-1 text-violet-200 hover:text-white">
      <span className="truncate">{shortAddress(txHash)}</span>
      <ArrowRight className="h-3.5 w-3.5 shrink-0" />
    </Link>
  )
}

function RawJsonBlock({ value, className = '' }: { value: unknown; className?: string }) {
  return (
    <pre className={`max-h-[520px] overflow-auto rounded-lg border border-white/10 bg-black/40 p-4 text-xs leading-5 text-neutral-300 ${className}`}>
      {JSON.stringify(value, null, 2)}
    </pre>
  )
}

function DetailPill({ label, value }: { label: string; value?: string | number | null }) {
  if (value === undefined || value === null || value === '') return null
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-500">{label}</p>
      <p className="mt-1 truncate text-sm font-semibold text-white">{value}</p>
    </div>
  )
}

function InfoRow({ label, children, accent = false }: { label: string; children: ReactNode; accent?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm text-neutral-400">
      <span className="shrink-0">{label}</span>
      <span className={`min-w-0 truncate text-right font-semibold ${accent ? 'text-amber-200' : 'text-white'}`}>{children}</span>
    </div>
  )
}

function CompactDisclosure({
  title,
  meta,
  children,
  defaultOpen = false,
}: {
  title: string
  meta?: ReactNode
  children: ReactNode
  defaultOpen?: boolean
}) {
  return (
    <details open={defaultOpen} className="rounded-lg border border-white/10 bg-grey-16-60 shadow-[0_20px_70px_rgba(0,0,0,0.24)]">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-white">{title}</span>
          {meta && <span className="mt-1 block truncate text-xs text-neutral-500">{meta}</span>}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-neutral-500" />
      </summary>
      <div className="space-y-3 border-t border-white/10 p-4 text-sm">
        {children}
      </div>
    </details>
  )
}

function ImageDeliverableView({ job, value }: { job: AcpJob; value: unknown }) {
  const resultInput = recordValue(value, 'input')
  const prompt = firstPresentString(
    stringValue(value, 'prompt'),
    stringValue(resultInput, 'prompt'),
    stringValue(job.input, 'prompt'),
  )
  const faceReferenceUrl = firstPresentString(
    stringValue(value, 'faceReferenceUrl'),
    stringValue(resultInput, 'faceReferenceUrl'),
    stringValue(job.input, 'faceReferenceUrl'),
    job.tokenImage,
  )
  const count = numericValue(value, 'count') ?? numericValue(resultInput, 'count') ?? numericValue(job.input, 'count') ?? 4
  const aspectRatio = firstPresentString(
    stringValue(value, 'aspectRatio'),
    stringValue(resultInput, 'aspectRatio'),
    stringValue(job.input, 'aspectRatio'),
  )
  const model = firstPresentString(
    stringValue(value, 'model'),
    stringValue(resultInput, 'model'),
    stringValue(job.input, 'model'),
  )
  const taskId = firstPresentString(stringValue(value, 'taskId'), stringValue(value, 'imageTaskId'), stringValue(value, 'traceId'))
  const summary = stringValue(value, 'summary')
  const imageAssets = collectImageAssets(value)
  const displayAssets: ImageDeliverableAsset[] = imageAssets.length > 0
    ? imageAssets
    : Array.from({ length: Math.max(1, Math.min(Number(count) || 4, 8)) }, (_, index) => ({
      label: `Image ${index + 1}`,
      status: stringValue(value, 'status') || 'prepared',
      prompt,
      aspectRatio,
    }))

  return (
    <div className="mt-4 space-y-4">
      <div className="grid gap-4 xl:grid-cols-[280px_minmax(0,1fr)]">
        <div className="overflow-hidden rounded-lg border border-white/10 bg-black/30">
          {faceReferenceUrl ? (
            <img src={faceReferenceUrl} alt="" className="aspect-[4/5] w-full object-cover" />
          ) : (
            <div className="flex aspect-[4/5] items-center justify-center text-neutral-500">
              <ImageIcon className="h-10 w-10" />
            </div>
          )}
          <div className="border-t border-white/10 p-3">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-neutral-500">Face Reference</p>
            <p className="mt-1 truncate text-sm text-neutral-300">{faceReferenceUrl || '-'}</p>
          </div>
        </div>
        <div className="space-y-4">
          <div>
            <div className="flex items-center gap-2 text-violet-200">
              <ImageIcon className="h-5 w-5" />
              <span className="text-sm font-semibold">Idol Image Pack</span>
            </div>
            <p className="mt-2 text-sm leading-6 text-neutral-300">{summary || 'Image generation request prepared.'}</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <DetailPill label="Count" value={count} />
            <DetailPill label="Aspect" value={aspectRatio} />
            <DetailPill label="Model" value={model} />
            <DetailPill label="Task" value={taskId ? shortAddress(taskId) : undefined} />
          </div>
          {prompt && (
            <div className="rounded-lg border border-white/10 bg-black/30 p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-neutral-500">Prompt</p>
              <p className="mt-2 text-sm leading-6 text-neutral-200">{prompt}</p>
            </div>
          )}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {displayAssets.map((asset, index) => (
          <div key={`${asset.label}-${index}`} className="overflow-hidden rounded-lg border border-white/10 bg-black/25">
            {asset.imageUrl ? (
              <img src={asset.imageUrl} alt="" className="aspect-[4/5] w-full object-cover" />
            ) : (
              <div className="flex aspect-[4/5] flex-col items-center justify-center gap-3 bg-white/[0.03] text-neutral-500">
                <ImageIcon className="h-8 w-8" />
                <span className="text-xs uppercase tracking-[0.14em]">{asset.status || 'prepared'}</span>
              </div>
            )}
            <div className="space-y-1 border-t border-white/10 p-3">
              <p className="font-semibold text-white">{asset.label}</p>
              <p className="truncate text-xs text-neutral-500">{asset.aspectRatio || aspectRatio || asset.status || 'image output'}</p>
              {isHttpUrl(asset.imageUrl) && (
                <a href={asset.imageUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-violet-200 hover:text-white">
                  Open asset <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
        ))}
      </div>
      <details className="rounded-lg border border-white/10 bg-black/20 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-neutral-300">Raw JSON</summary>
        <RawJsonBlock value={value} className="mt-3 max-h-[360px]" />
      </details>
    </div>
  )
}

function MusicDeliverableView({ job, value }: { job: AcpJob; value: unknown }) {
  const resultInput = recordValue(value, 'input')
  const caption = firstPresentString(
    stringValue(value, 'caption'),
    stringValue(resultInput, 'caption'),
    stringValue(job.input, 'caption'),
  )
  const lyrics = firstPresentString(
    stringValue(value, 'lyrics'),
    stringValue(resultInput, 'lyrics'),
    stringValue(job.input, 'lyrics'),
  )
  const audioUrl = firstPresentString(stringValue(value, 'audioUrl'), stringValue(value, 'url'), stringValue(value, 'uri'))
  const trackId = firstPresentString(stringValue(value, 'trackId'), stringValue(value, 'musicTaskId'), stringValue(value, 'traceId'))
  const genre = firstPresentString(stringValue(value, 'genre'), stringValue(resultInput, 'genre'), stringValue(job.input, 'genre'))
  const mood = firstPresentString(stringValue(value, 'mood'), stringValue(resultInput, 'mood'), stringValue(job.input, 'mood'))
  const bpm = numericValue(value, 'bpm') ?? numericValue(resultInput, 'bpm') ?? numericValue(job.input, 'bpm')
  const key = firstPresentString(stringValue(value, 'key'), stringValue(resultInput, 'key'), stringValue(job.input, 'key'))
  const durationSeconds = numericValue(value, 'durationSeconds') ?? numericValue(resultInput, 'durationSeconds') ?? numericValue(job.input, 'durationSeconds')
  const endpoint = firstPresentString(stringValue(value, 'endpoint'), stringValue(resultInput, 'endpoint'))
  const playableAudioUrl = isHttpUrl(audioUrl) || Boolean(audioUrl?.startsWith('data:audio') || audioUrl?.startsWith('blob:'))

  return (
    <div className="mt-4 space-y-4">
      <div className="grid gap-4 xl:grid-cols-[260px_minmax(0,1fr)]">
        <div className="rounded-lg border border-white/10 bg-[linear-gradient(145deg,rgba(88,28,135,0.45),rgba(8,9,13,0.9))] p-5">
          <div className="flex aspect-square items-center justify-center rounded-lg border border-white/10 bg-black/30">
            <Music className="h-16 w-16 text-violet-200" />
          </div>
          <div className="mt-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-violet-200">Track</p>
            <p className="mt-1 truncate text-lg font-semibold text-white">{trackId || 'Prepared music task'}</p>
          </div>
        </div>
        <div className="space-y-4">
          <div>
            <div className="flex items-center gap-2 text-violet-200">
              <Music className="h-5 w-5" />
              <span className="text-sm font-semibold">Music Track</span>
            </div>
            <p className="mt-2 text-sm leading-6 text-neutral-300">{stringValue(value, 'summary') || 'Music generation request prepared.'}</p>
          </div>
          {playableAudioUrl ? (
            <audio controls src={audioUrl} className="w-full" />
          ) : (
            <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-black/30 p-4 text-neutral-300">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-violet-500/20 text-violet-100">
                <Play className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-white">Audio task prepared</p>
                <p className="truncate text-sm text-neutral-500">{audioUrl || endpoint || 'No audio URL returned yet'}</p>
              </div>
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <DetailPill label="Duration" value={durationSeconds ? `${durationSeconds}s` : undefined} />
            <DetailPill label="BPM" value={bpm} />
            <DetailPill label="Key" value={key} />
            <DetailPill label="Mood" value={mood} />
            <DetailPill label="Genre" value={genre} />
            <DetailPill label="Endpoint" value={endpoint} />
          </div>
          {isHttpUrl(audioUrl) && (
            <a href={audioUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm font-semibold text-violet-100 hover:bg-white/10">
              Open audio artifact <ExternalLink className="h-4 w-4" />
            </a>
          )}
        </div>
      </div>
      {caption && (
        <div className="rounded-lg border border-white/10 bg-black/30 p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-neutral-500">Caption</p>
          <p className="mt-2 text-sm leading-6 text-neutral-200">{caption}</p>
        </div>
      )}
      {lyrics && (
        <div className="rounded-lg border border-white/10 bg-black/30 p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-neutral-500">Lyrics</p>
          <pre className="mt-2 whitespace-pre-wrap text-sm leading-6 text-neutral-200">{lyrics}</pre>
        </div>
      )}
      <details className="rounded-lg border border-white/10 bg-black/20 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-neutral-300">Raw JSON</summary>
        <RawJsonBlock value={value} className="mt-3 max-h-[360px]" />
      </details>
    </div>
  )
}

function JobDeliverableView({ job }: { job: AcpJob }) {
  const value = unwrapDeliverableResult(job.result || { pending: true, input: job.input })
  const template = inferDeliverableTemplate(job, value)

  if (template === 'image') return <ImageDeliverableView job={job} value={value} />
  if (template === 'music') return <MusicDeliverableView job={job} value={value} />

  return <RawJsonBlock value={value} className="mt-4" />
}

function MyJobsView() {
  const [localJobs, setLocalJobs] = useState<AcpJob[]>([])
  const [remoteJobs, setRemoteJobs] = useState<AcpJob[]>([])
  const [isLoadingRemote, setLoadingRemote] = useState(false)
  const [remoteError, setRemoteError] = useState<string | null>(null)
  const [tab, setTab] = useState<'REQUESTED' | 'PROCESSING' | 'COMPLETED' | 'SELLING'>('REQUESTED')
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'BUYER' | 'SELLER' | 'EVALUATOR'>('ALL')
  const { accessToken, isLoggedIn } = useAuth()

  useEffect(() => {
    setLocalJobs(readLocalJobs())
  }, [])

  useEffect(() => {
    if (!isLoggedIn || !accessToken) {
      setRemoteJobs([])
      return
    }
    let cancelled = false
    setLoadingRemote(true)
    listMyJobs(accessToken)
      .then((items) => {
        if (cancelled) return
        setRemoteJobs(items)
        setRemoteError(null)
      })
      .catch((error) => {
        if (!cancelled) setRemoteError(errorMessage(error))
      })
      .finally(() => {
        if (!cancelled) setLoadingRemote(false)
      })
    return () => {
      cancelled = true
    }
  }, [accessToken, isLoggedIn])

  const jobs = useMemo(() => {
    const byId = new Map<string, AcpJob>()
    ;[...localJobs, ...remoteJobs].forEach((job) => byId.set(job.id, job))
    return Array.from(byId.values())
  }, [localJobs, remoteJobs])
  const completedJobs = jobs.filter((job) => isTerminalJobStatus(job.status))
  const activeJobs = jobs.filter((job) => ['PROCESSING', 'FUNDED', 'RUNNING', 'SUBMITTED', 'EVALUATING', 'APPROVED'].includes(job.status))
  const requestedJobs = jobs.filter((job) => ['REQUESTED', 'PENDING'].includes(job.status))
  const sellingJobs = jobs.filter((job) => job.status === 'SELLING')
  const totalEarned = formatUsdc(sumUsdc(completedJobs.map((job) => job.payoutUsdc)))
  const recentJobs = jobs.slice(0, 3)
  const jobTabs: Array<{ id: typeof tab; label: string; count: number; icon: LucideIcon }> = [
    { id: 'REQUESTED', label: 'Requested', count: requestedJobs.length, icon: Sparkles },
    { id: 'PROCESSING', label: 'Processing', count: activeJobs.length, icon: Clock3 },
    { id: 'COMPLETED', label: 'Completed', count: completedJobs.length, icon: CheckCircle2 },
    { id: 'SELLING', label: 'Selling', count: sellingJobs.length, icon: ReceiptText },
  ]
  const filteredJobs = jobs.filter((job) => {
    if (roleFilter !== 'ALL' && !job.roles?.includes(roleFilter)) return false
    if (tab === 'PROCESSING') return ['PROCESSING', 'FUNDED', 'RUNNING', 'SUBMITTED', 'EVALUATING', 'APPROVED'].includes(job.status)
    if (tab === 'COMPLETED') return isTerminalJobStatus(job.status)
    if (tab === 'REQUESTED') return ['REQUESTED', 'PENDING'].includes(job.status)
    return job.status === tab
  })

  return (
    <PageShell title="My Jobs" subtitle="Track requested, running, completed, and selling ACP jobs. Payment values are shown in USDC.">
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_370px]">
        <section className="min-w-0">
          <div className="border-b border-white/10">
            <div className="grid grid-cols-2 gap-x-6 gap-y-2 lg:grid-cols-4">
              {jobTabs.map(({ id, label, count, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  className={`flex min-h-[68px] items-center justify-between gap-3 border-b-2 px-2 text-left transition ${tab === id ? 'border-violet-300 text-white' : 'border-transparent text-neutral-400 hover:border-white/20 hover:text-white'}`}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <Icon className="h-5 w-5 shrink-0" />
                    <span className="truncate text-sm font-semibold">{label}</span>
                  </span>
                  <span className="flex h-7 min-w-[1.75rem] shrink-0 items-center justify-center rounded-full bg-white/10 px-2 text-xs font-semibold text-white">{count}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            {(['ALL', 'BUYER', 'SELLER', 'EVALUATOR'] as const).map((role) => (
              <button
                key={role}
                onClick={() => setRoleFilter(role)}
                className={`inline-flex h-10 items-center justify-center rounded-lg px-4 text-sm font-semibold transition ${roleFilter === role ? 'bg-emerald-500/15 text-white' : 'text-neutral-400 hover:bg-white/[0.04] hover:text-white'}`}
              >
                {role === 'ALL' ? 'All' : role.charAt(0) + role.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
          <div className="mt-8 overflow-hidden border-t border-white/10">
            {isLoadingRemote && (
              <div className="flex items-center gap-2 border-b border-white/10 px-6 py-3 text-sm text-neutral-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading jobs from ACP API
              </div>
            )}
            {remoteError && (
              <div className="border-b border-amber-400/20 bg-amber-500/10 px-6 py-3 text-sm text-amber-100">
                Using local job history. API error: {remoteError}
              </div>
            )}
            <div className="hidden border-b border-white/10 px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500 md:grid md:grid-cols-[minmax(0,1fr)_140px_120px_160px]">
              <span>Job</span>
              <span>Status</span>
              <span>Payment</span>
              <span>Requested</span>
            </div>
            {filteredJobs.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-neutral-500">No jobs in this state yet.</div>
            ) : (
              filteredJobs.map((job) => <JobRow key={job.id} job={job} />)
            )}
          </div>
        </section>
        <div className="flex flex-col gap-4">
          <Panel>
            <h2 className="text-lg font-semibold">Job Summary</h2>
            <div className="mt-3">
              <MetricRow icon={WalletCards} label="Total settled" value={`${totalEarned} USDC`} tone="violet" />
              <MetricRow icon={CheckCircle2} label="Jobs completed" value={String(completedJobs.length)} tone="emerald" />
              <MetricRow icon={Play} label="Active jobs" value={String(activeJobs.length)} tone="cyan" />
              <MetricRow icon={SlidersHorizontal} label="Tracked jobs" value={String(jobs.length)} tone="violet" />
            </div>
          </Panel>
          <Panel>
            <h2 className="text-lg font-semibold">Recent Activity</h2>
            <div className="mt-4 space-y-3 text-sm text-neutral-400">
              {recentJobs.length === 0 ? (
                <p className="text-sm text-neutral-500">No recent ACP job activity.</p>
              ) : recentJobs.map((job) => (
                <Activity key={job.id} label={`${job.title} · ${job.status}`} value={money(job.payoutUsdc)} />
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </PageShell>
  )
}

function JobRow({ job }: { job: AcpJob }) {
  return (
    <Link href={`/agent-commerce/jobs/${job.id}`} className="grid min-h-[96px] gap-3 border-b border-white/10 p-4 transition hover:bg-white/[0.04] md:grid-cols-[minmax(0,1fr)_140px_120px_160px] md:items-center">
      <div className="flex min-w-0 items-center gap-3">
        <img src={job.tokenImage} alt="" className="h-16 w-16 rounded-lg object-cover ring-1 ring-white/10" />
        <div className="min-w-0">
          <h3 className="truncate text-lg font-semibold text-white">{job.title}</h3>
          <p className="mt-1 line-clamp-2 text-sm text-neutral-400">Requested for {job.tokenSymbol} by {job.providerName}</p>
          {job.roles?.length ? (
            <p className="mt-2 text-xs font-semibold uppercase tracking-[0.12em] text-emerald-200">{job.roles.join(' / ')}</p>
          ) : null}
        </div>
      </div>
      <StatusPill status={job.status} />
      <span className="text-sm font-semibold text-amber-200">{money(job.payoutUsdc)}</span>
      <span className="text-sm text-neutral-500">{job.createdAt}</span>
    </Link>
  )
}

function Activity({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4 last:border-b-0">
      <span className="flex min-w-0 gap-3">
        <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-violet-400 shadow-[0_0_18px_rgba(167,139,250,0.65)]" />
        <span className="min-w-0 text-neutral-300">{label}</span>
      </span>
      <span className={`shrink-0 ${value.startsWith('+') ? 'text-emerald-300' : 'text-neutral-300'}`}>{value}</span>
    </div>
  )
}

function WalletJobActionRow({
  job,
  note,
  actionLabel,
  actionIcon: ActionIcon,
  isBusy,
  onAction,
}: {
  job: AcpJob
  note: string
  actionLabel?: string
  actionIcon?: LucideIcon
  isBusy?: boolean
  onAction?: () => void
}) {
  return (
    <div className="grid gap-4 border-b border-white/10 py-4 last:border-b-0 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
      <div className="flex min-w-0 gap-3">
        <img src={job.tokenImage} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover ring-1 ring-white/10" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate font-semibold text-white">{job.title}</h3>
            <StatusPill status={job.status} />
          </div>
          <p className="mt-1 text-sm text-neutral-500">{job.providerName} · {money(job.payoutUsdc)}</p>
          <p className="mt-1 text-xs leading-5 text-neutral-500">{note}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 lg:justify-end">
        {onAction && actionLabel && ActionIcon && (
          <button
            type="button"
            disabled={isBusy}
            onClick={onAction}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-gradient-button px-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ActionIcon className="h-4 w-4" />}
            {actionLabel}
          </button>
        )}
        <Link href={`/agent-commerce/jobs/${job.id}`} className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/10 px-3 text-sm font-semibold text-neutral-200 hover:bg-white/10">
          Details
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  )
}

function WalletView() {
  const { accessToken, isLoggedIn, walletAddresses } = useAuth()
  const { signTransaction } = useTransactionSigner()
  const [usdcBalance, setUsdcBalance] = useState<AcpUsdcBalance | null>(null)
  const [balanceError, setBalanceError] = useState<string | null>(null)
  const [localJobs, setLocalJobs] = useState<AcpJob[]>([])
  const [remoteJobs, setRemoteJobs] = useState<AcpJob[]>([])
  const [isLoadingJobs, setLoadingJobs] = useState(false)
  const [jobsError, setJobsError] = useState<string | null>(null)
  const [offerings, setOfferings] = useState<AcpOffering[]>([])
  const [activeAction, setActiveAction] = useState<WalletAction>('fund')
  const [busyJobId, setBusyJobId] = useState<string | null>(null)
  const [actionMessage, setActionMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const walletAddress = walletAddresses.solanaAddress
  const jobs = useMemo(() => mergeJobs(localJobs, remoteJobs), [localJobs, remoteJobs])
  const fundableJobs = jobs.filter(isFundableJob)
  const refundableJobs = jobs.filter(isRefundableJob)
  const settlementJobs = jobs.filter(isSettlementJob)
  const activeCopy = walletActionCopy(activeAction)
  const displayBalance = usdcBalance?.balance ?? '0.000000'
  const lockedUsdc = formatUsdc(sumUsdc(jobs.filter((job) => !isTerminalJobStatus(job.status)).map((job) => job.payoutUsdc)))
  const totalSpent = formatUsdc(sumUsdc(jobs.filter((job) => isTerminalJobStatus(job.status)).map((job) => job.payoutUsdc)))
  const completedCount = jobs.filter((job) => isTerminalJobStatus(job.status)).length
  const averageCost = completedCount ? formatUsdc(Number(totalSpent) / completedCount) : '0.00'

  useEffect(() => {
    setLocalJobs(readLocalJobs())
    let cancelled = false
    listOfferings()
      .then((items) => {
        if (!cancelled) setOfferings(items)
      })
      .catch(() => {
        if (!cancelled) setOfferings([])
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!walletAddress) {
      setUsdcBalance(null)
      return
    }
    let cancelled = false
    getWalletUsdcBalance(walletAddress)
      .then((balance) => {
        if (cancelled) return
        setUsdcBalance(balance)
        setBalanceError(null)
      })
      .catch((error) => {
        if (!cancelled) setBalanceError(errorMessage(error))
      })
    return () => {
      cancelled = true
    }
  }, [walletAddress])

  useEffect(() => {
    if (!isLoggedIn || !accessToken) {
      setRemoteJobs([])
      setJobsError(null)
      return
    }
    let cancelled = false
    setLoadingJobs(true)
    listMyJobs(accessToken)
      .then((items) => {
        if (cancelled) return
        setRemoteJobs(items)
        setJobsError(null)
      })
      .catch((error) => {
        if (!cancelled) setJobsError(errorMessage(error))
      })
      .finally(() => {
        if (!cancelled) setLoadingJobs(false)
      })
    return () => {
      cancelled = true
    }
  }, [accessToken, isLoggedIn])

  const rememberJob = (job: AcpJob) => {
    saveLocalJob(job)
    setLocalJobs(readLocalJobs())
    setRemoteJobs((items) => [job, ...items.filter((item) => item.id !== job.id)])
  }

  const signAndSendWalletTransaction = async (rawTransaction?: string) => {
    if (!rawTransaction) throw new Error('Wallet backend did not return an unsigned escrow transaction')
    const signed = await signTransaction(rawTransaction)
    return sendSignedTransaction(signed)
  }

  const requireWalletAccess = () => {
    if (!accessToken || !walletAddress) {
      throw new Error('Login with a Solana wallet before managing ACP escrow')
    }
    return { token: accessToken, wallet: walletAddress }
  }

  const fundWalletJob = async (job: AcpJob) => {
    setBusyJobId(job.id)
    setActionError(null)
    try {
      const { token, wallet } = requireWalletAccess()
      let updated = job
      let createTxHash = typeof updated.escrow?.createTxHash === 'string' ? updated.escrow.createTxHash : undefined
      if (!createTxHash) {
        setActionMessage('Preparing create_job escrow transaction')
        updated = await fundAcpJob(token, updated.id, {
          stage: 'CREATE_ESCROW',
          buyerWallet: wallet,
        })
        const createEscrowTx = getEscrowTransaction(updated, 'CREATE_ESCROW')
        if (createEscrowTx?.requiresProgramDeploy) {
          throw new Error(createEscrowTx.message || 'ACP escrow program is not deployed/configured for devnet')
        }
        createTxHash = await signAndSendWalletTransaction(createEscrowTx?.transaction)
      }

      setActionMessage('Preparing fund_job USDC transaction')
      updated = await fundAcpJob(token, updated.id, {
        stage: 'FUND_ESCROW',
        createTxHash,
        buyerWallet: wallet,
      })
      const fundEscrowTx = getEscrowTransaction(updated, 'FUND_ESCROW')
      if (fundEscrowTx?.requiresProgramDeploy) {
        throw new Error(fundEscrowTx.message || 'ACP escrow program is not deployed/configured for devnet')
      }
      const fundingTxHash = await signAndSendWalletTransaction(fundEscrowTx?.transaction)

      setActionMessage('Recording funded escrow')
      updated = await fundAcpJob(token, updated.id, {
        stage: 'FUND_ESCROW',
        createTxHash,
        fundingTxHash,
        buyerWallet: wallet,
      })
      rememberJob(updated)
      setActionMessage('Escrow funded')
    } catch (error) {
      setActionError(errorMessage(error))
      setActionMessage(null)
    } finally {
      setBusyJobId(null)
    }
  }

  const refundWalletJob = async (job: AcpJob) => {
    setBusyJobId(job.id)
    setActionError(null)
    try {
      const { token, wallet } = requireWalletAccess()
      const evaluatorWallet = wallet || job.buyerWallet
      setActionMessage('Preparing refund transaction')
      const prepared = await refundAcpJob(token, job.id, {
        evaluatorWallet,
        buyerWallet: wallet,
      })
      const refundTx = prepared.escrow?.refund
      if (refundTx?.requiresProgramDeploy) {
        throw new Error(refundTx.message || 'ACP escrow refund transaction is not available')
      }
      const txHash = await signAndSendWalletTransaction(refundTx?.transaction)
      setActionMessage('Recording refunded escrow')
      const updated = await refundAcpJob(token, job.id, {
        txHash,
        evaluatorWallet,
        buyerWallet: wallet,
      })
      rememberJob(updated)
      setActionMessage('Escrow refunded')
    } catch (error) {
      setActionError(errorMessage(error))
      setActionMessage(null)
    } finally {
      setBusyJobId(null)
    }
  }

  const releaseWalletJob = async (job: AcpJob) => {
    setBusyJobId(job.id)
    setActionError(null)
    try {
      const { token, wallet } = requireWalletAccess()
      const evaluatorWallet = wallet || job.buyerWallet
      setActionMessage('Preparing release transaction')
      const prepared = await releaseAcpJob(token, job.id, { evaluatorWallet })
      const releaseTx = prepared.escrow?.release
      if (releaseTx?.requiresProgramDeploy) {
        throw new Error(releaseTx.message || 'ACP escrow release transaction is not available')
      }
      const txHash = await signAndSendWalletTransaction(releaseTx?.transaction)
      setActionMessage('Recording released settlement')
      const updated = await releaseAcpJob(token, job.id, {
        txHash,
        evaluatorWallet,
      })
      rememberJob(updated)
      setActionMessage('Settlement released')
    } catch (error) {
      setActionError(errorMessage(error))
      setActionMessage(null)
    } finally {
      setBusyJobId(null)
    }
  }

  return (
    <PageShell title="ACP Wallet / USDC Escrow" subtitle="Manage USDC reserved for agent jobs, view usage, and track evaluator-gated settlement.">
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_390px]">
        <section className="min-w-0">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_420px]">
            <div>
              <p className="text-sm text-neutral-400">My USDC Balance</p>
              <p className="mt-5 text-5xl font-semibold tracking-normal text-white sm:text-6xl">{displayBalance} USDC</p>
              <p className="mt-2 text-sm text-neutral-500">
                {usdcBalance ? `ATA ${shortAddress(usdcBalance.ata)}` : 'Used for running ACP agent jobs and paying provider fees.'}
              </p>
              {balanceError && <p className="mt-2 text-sm text-amber-100">{balanceError}</p>}
              <div className="mt-8 grid grid-cols-2 divide-x divide-white/10">
                <div className="pr-5">
                  <p className="text-sm text-neutral-500">Tracked active</p>
                  <p className="mt-3 text-xl font-semibold text-white">{lockedUsdc} USDC</p>
                </div>
                <div className="pl-5">
                  <p className="text-sm text-neutral-500">Pending jobs</p>
                  <p className="mt-3 text-xl font-semibold text-white">{jobs.filter((job) => !isTerminalJobStatus(job.status)).length}</p>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-1 border-t border-white/10 sm:grid-cols-2 sm:border-t-0 lg:border-l lg:pl-6">
              <WalletActionButton
                icon={WalletCards}
                label="Fund Job Escrow"
                description="Lock USDC for a selected agent job."
                badge={fundableJobs.length}
                active={activeAction === 'fund'}
                onClick={() => setActiveAction('fund')}
              />
              <WalletActionButton
                icon={RefreshCcw}
                label="Refund Escrow"
                description="Recover funds from rejected or expired jobs."
                badge={refundableJobs.length}
                active={activeAction === 'refund'}
                onClick={() => setActiveAction('refund')}
              />
              <WalletActionButton
                icon={ReceiptText}
                label="Job Ledger"
                description="Review funded and settled jobs."
                badge={jobs.length}
                href="/agent-commerce/my-jobs"
              />
              <WalletActionButton
                icon={ShieldCheck}
                label="Release & Settlement"
                description="Release approved jobs and inspect receipts."
                badge={settlementJobs.length}
                active={activeAction === 'settlement'}
                onClick={() => setActiveAction('settlement')}
              />
            </div>
          </div>
          <section className="mt-10 border-t border-white/10 pt-8">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <h2 className="text-lg font-semibold">{activeCopy.title}</h2>
                <p className="mt-1 text-sm leading-6 text-neutral-500">{activeCopy.description}</p>
              </div>
              {isLoadingJobs && (
                <span className="inline-flex items-center gap-2 text-sm text-neutral-400">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading jobs
                </span>
              )}
            </div>
            {!isLoggedIn && (
              <div className="mt-5 rounded-lg border border-amber-400/20 bg-amber-500/10 p-4 text-sm text-amber-100">
                Login with a Solana wallet to manage ACP escrow actions.
              </div>
            )}
            {jobsError && (
              <div className="mt-5 rounded-lg border border-amber-400/20 bg-amber-500/10 p-4 text-sm text-amber-100">
                Using local job history. API error: {jobsError}
              </div>
            )}
            {actionError && (
              <div className="mt-5 rounded-lg border border-red-400/20 bg-red-500/10 p-4 text-sm text-red-100">
                {actionError}
              </div>
            )}
            {actionMessage && (
              <div className="mt-5 rounded-lg border border-violet-300/20 bg-violet-500/10 p-4 text-sm text-violet-100">
                {actionMessage}
              </div>
            )}
            <div className="mt-5 border-t border-white/10">
              {activeAction === 'fund' && (
                fundableJobs.length === 0 ? (
                  <div className="py-10 text-center">
                    <p className="text-sm font-semibold text-white">{activeCopy.emptyTitle}</p>
                    <p className="mt-2 text-sm text-neutral-500">{activeCopy.emptyDescription}</p>
                    <Link href="/agent-commerce" className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg border border-white/10 px-3 text-sm font-semibold text-violet-100 hover:bg-white/10">
                      Browse Offerings
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                ) : (
                  fundableJobs.map((job) => (
                    <WalletJobActionRow
                      key={job.id}
                      job={job}
                      note={job.escrow?.createTxHash ? 'Escrow account prepared. Fund the job with USDC.' : 'Create escrow, then fund it with USDC.'}
                      actionLabel="Fund Escrow"
                      actionIcon={WalletCards}
                      isBusy={busyJobId === job.id}
                      onAction={() => fundWalletJob(job)}
                    />
                  ))
                )
              )}
              {activeAction === 'refund' && (
                refundableJobs.length === 0 ? (
                  <div className="py-10 text-center">
                    <p className="text-sm font-semibold text-white">{activeCopy.emptyTitle}</p>
                    <p className="mt-2 text-sm text-neutral-500">{activeCopy.emptyDescription}</p>
                  </div>
                ) : (
                  refundableJobs.map((job) => (
                    <WalletJobActionRow
                      key={job.id}
                      job={job}
                      note="This job can prepare a refund transaction for the buyer escrow."
                      actionLabel="Refund"
                      actionIcon={RefreshCcw}
                      isBusy={busyJobId === job.id}
                      onAction={() => refundWalletJob(job)}
                    />
                  ))
                )
              )}
              {activeAction === 'settlement' && (
                settlementJobs.length === 0 ? (
                  <div className="py-10 text-center">
                    <p className="text-sm font-semibold text-white">{activeCopy.emptyTitle}</p>
                    <p className="mt-2 text-sm text-neutral-500">{activeCopy.emptyDescription}</p>
                  </div>
                ) : (
                  settlementJobs.map((job) => (
                    <WalletJobActionRow
                      key={job.id}
                      job={job}
                      note={job.status === 'APPROVED' ? 'Approved result is ready for escrow release.' : 'Open the detail page to inspect evaluator and settlement ledger entries.'}
                      actionLabel={job.status === 'APPROVED' ? 'Release' : undefined}
                      actionIcon={job.status === 'APPROVED' ? ShieldCheck : undefined}
                      isBusy={busyJobId === job.id}
                      onAction={job.status === 'APPROVED' ? () => releaseWalletJob(job) : undefined}
                    />
                  ))
                )
              )}
            </div>
          </section>
          <section className="mt-10 border-t border-white/10 pt-8">
            <div>
              <h2 className="text-lg font-semibold">USDC Usage Overview</h2>
            </div>
            <div className="mt-5 grid gap-0 lg:grid-cols-3">
              <UsageMetricItem icon={WalletCards} label="Total settled" value={`${totalSpent} USDC`} tone="violet" />
              <UsageMetricItem icon={CheckCircle2} label="Jobs completed" value={String(completedCount)} tone="emerald" />
              <UsageMetricItem icon={BarChart3} label="Avg. cost / job" value={`${averageCost} USDC`} tone="cyan" />
            </div>
          </section>
        </section>
        <aside className="flex flex-col gap-8 xl:border-l xl:border-white/10 xl:pl-8">
          <section>
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-lg font-semibold">Wallet</h2>
              <span className="flex h-10 w-10 items-center justify-center rounded-full border border-violet-300/20 bg-violet-500/10 text-violet-200">
                <WalletCards className="h-5 w-5" />
              </span>
            </div>
            <div className="mt-5">
              <WalletDetailRow label="Wallet" value={walletAddress} />
              <WalletDetailRow label="USDC mint" value={usdcBalance?.usdcMint} />
              <WalletDetailRow label="ATA" value={usdcBalance?.ata} />
              <WalletDetailRow label="Network" value={usdcBalance?.network || 'devnet'} />
            </div>
          </section>
          <section>
            <h2 className="text-lg font-semibold">Recommended Jobs</h2>
            <div className="mt-4 space-y-3">
              {offerings.length === 0 ? (
                <p className="text-sm text-neutral-500">No public offerings are available.</p>
              ) : offerings.slice(0, 3).map((offering) => (
                <Link key={offering.id} href={`/agent-commerce/offerings/${offering.id}`} className="group flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.03] p-4 transition hover:border-violet-300/40 hover:bg-violet-500/10">
                  <div className="min-w-0">
                    <p className="font-semibold">{offering.shortTitle}</p>
                    <p className="mt-1 text-sm text-neutral-500">{money(offering.priceUsdc)}</p>
                  </div>
                  <ArrowRight className="h-5 w-5 shrink-0 text-violet-300 transition group-hover:translate-x-0.5" />
                </Link>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </PageShell>
  )
}

type ConsoleAgent = {
  id: string
  address: string
  poolAddress: string
  tokenMint?: string | null
  name: string
  symbol: string
  imageUrl: string
  marketCap: number
  unclaimedFeeSol: number
  source: 'created' | 'x-connected' | 'preview'
  providerProfile?: AcpProviderProfile
  agentAsset?: string
  linkedTokenMint?: string
}

function profileCoinToAgent(coin: ProfileCoin, source: ConsoleAgent['source']): ConsoleAgent {
  return {
    id: `${source}-${coin.id}`,
    address: coin.address,
    poolAddress: coin.poolAddress || coin.address,
    tokenMint: coin.tokenMint,
    name: coin.name,
    symbol: coin.ticker,
    imageUrl: coin.imageUrl,
    marketCap: coin.marketCap,
    unclaimedFeeSol: coin.unclaimedFeeSol,
    source,
    agentAsset: coin.agentNftMintAddress || undefined,
  }
}

function mergeAgents(created: ProfileCoin[], connected: ProfileCoin[]) {
  const map = new Map<string, ConsoleAgent>()
  created.forEach((coin) => map.set(coin.tokenMint || coin.address, profileCoinToAgent(coin, 'created')))
  connected.forEach((coin) => {
    const key = coin.tokenMint || coin.address
    const existing = map.get(key)
    map.set(key, existing ? { ...existing, source: 'x-connected' } : profileCoinToAgent(coin, 'x-connected'))
  })
  return Array.from(map.values())
}

function ConsoleView() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const tokenMintParam = searchParams.get('tokenMint') || ''
  const [agentFilter, setAgentFilter] = useState<'all' | 'created' | 'x-connected'>('all')
  const [agentQuery, setAgentQuery] = useState('')
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null)
  const [providerProfiles, setProviderProfiles] = useState<AcpProviderProfile[]>([])
  const [isLoadingProviderProfiles, setLoadingProviderProfiles] = useState(false)
  const [providerProfileError, setProviderProfileError] = useState<string | null>(null)
  const [publicOfferings, setPublicOfferings] = useState<AcpOffering[]>([])
  const [consoleBalance, setConsoleBalance] = useState<AcpUsdcBalance | null>(null)
  const [consoleAction, setConsoleAction] = useState<string | null>(null)
  const [consoleError, setConsoleError] = useState<string | null>(null)
  const { accessToken, isLoggedIn, walletAddresses } = useAuth()
  const { data: createdData, isLoading: isLoadingCreated, isError: isCreatedError } = useGetCoinsCreated(1, isLoggedIn)
  const { data: connectedData, isLoading: isLoadingConnected, isError: isConnectedError } = useGetCoinsXConnected(1, isLoggedIn)
  const capabilities = [
    { icon: BarChart3, title: 'Analytics', description: 'On-chain insights, market data, and performance.' },
    { icon: MessageSquareText, title: 'Content', description: 'Generate posts, scripts, and captions.' },
    { icon: Bot, title: 'Social', description: 'Engage, monitor trends, and manage socials.' },
    { icon: ImageIcon, title: 'Image Generation', description: 'Create branded visuals and style packs.' },
  ]
  const providerProfilesByToken = useMemo(() => {
    const map = new Map<string, AcpProviderProfile>()
    providerProfiles.forEach((profile) => map.set(profile.linkedTokenMint, profile))
    return map
  }, [providerProfiles])
  const userAgents = useMemo(
    () => mergeAgents(createdData?.coins ?? [], connectedData?.coins ?? []).map((agent) => {
      const providerProfile = providerProfilesByToken.get(agent.tokenMint || agent.address)
      if (!providerProfile) return agent
      return {
        ...agent,
        providerProfile,
        agentAsset: providerProfile.metaplexAgentAsset,
        linkedTokenMint: providerProfile.linkedTokenMint,
      }
    }),
    [createdData, connectedData, providerProfilesByToken]
  )
  const agents = useMemo(
    () => (isLoggedIn ? userAgents : []),
    [isLoggedIn, userAgents]
  )
  const visibleAgents = agents.filter((agent) => {
    const matchesFilter = agentFilter === 'all' || agent.source === agentFilter
    const normalizedQuery = agentQuery.trim().toLowerCase()
    const matchesQuery =
      !normalizedQuery ||
      agent.name.toLowerCase().includes(normalizedQuery) ||
      agent.symbol.toLowerCase().includes(normalizedQuery) ||
      agent.address.toLowerCase().includes(normalizedQuery)
    return matchesFilter && matchesQuery
  })
  const selectedAgent = agents.find((agent) => agent.id === selectedAgentId) || agents[0] || null
  const agentDisplayName = selectedAgent ? `${selectedAgent.name} Agent` : 'No agent selected'
  const agentSymbol = selectedAgent?.symbol || selectedAgent?.name || 'agent'
  const selectedProviderProfile = selectedAgent?.providerProfile
  const selectedTokenNeedsActivation = Boolean(selectedAgent && !selectedProviderProfile)
  const isLoadingAgents = isLoggedIn && (isLoadingCreated || isLoadingConnected || isLoadingProviderProfiles)
  const hasAgentLoadError = isLoggedIn && Boolean(isCreatedError || isConnectedError || providerProfileError)
  const sourceLabel =
    selectedAgent?.source === 'created'
      ? 'Created token'
      : selectedAgent?.source === 'x-connected'
        ? 'X-connected token'
        : 'No agent'
  const agentCommerceStatus = selectedProviderProfile
    ? 'Jobs active'
    : selectedAgent
      ? 'Jobs inactive'
      : '-'

  const refreshProviderProfiles = async () => {
    if (!accessToken) return
    setLoadingProviderProfiles(true)
    try {
      const items = await listMyProviderProfiles(accessToken)
      setProviderProfiles(items)
      setProviderProfileError(null)
    } catch (error) {
      setProviderProfileError(errorMessage(error))
    } finally {
      setLoadingProviderProfiles(false)
    }
  }

  useEffect(() => {
    if (!selectedAgentId && agents[0]) {
      setSelectedAgentId(agents[0].id)
    }
  }, [agents, selectedAgentId])

  useEffect(() => {
    if (!isLoggedIn || !accessToken) {
      setProviderProfiles([])
      return
    }
    let cancelled = false
    setLoadingProviderProfiles(true)
    listMyProviderProfiles(accessToken)
      .then((items) => {
        if (cancelled) return
        setProviderProfiles(items)
        setProviderProfileError(null)
      })
      .catch((error) => {
        if (!cancelled) setProviderProfileError(errorMessage(error))
      })
      .finally(() => {
        if (!cancelled) setLoadingProviderProfiles(false)
      })
    return () => {
      cancelled = true
    }
  }, [accessToken, isLoggedIn])

  useEffect(() => {
    let cancelled = false
    listOfferings()
      .then((items) => {
        if (!cancelled) setPublicOfferings(items)
      })
      .catch(() => {
        if (!cancelled) setPublicOfferings([])
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!walletAddresses.solanaAddress) {
      setConsoleBalance(null)
      return
    }
    let cancelled = false
    getWalletUsdcBalance(walletAddresses.solanaAddress)
      .then((balance) => {
        if (!cancelled) setConsoleBalance(balance)
      })
      .catch(() => {
        if (!cancelled) setConsoleBalance(null)
      })
    return () => {
      cancelled = true
    }
  }, [walletAddresses.solanaAddress])

  useEffect(() => {
    if (!tokenMintParam) return
    const tokenAgent = agents.find((agent) => agent.address === tokenMintParam || agent.tokenMint === tokenMintParam || agent.linkedTokenMint === tokenMintParam)
    if (tokenAgent) setSelectedAgentId(tokenAgent.id)
  }, [agents, tokenMintParam])

  const activateSelectedJobs = async () => {
    if (!accessToken) {
      setConsoleError('Login is required to activate jobs')
      return
    }
    if (!selectedAgent) {
      setConsoleError('Select a DBC-created token before activating jobs')
      return
    }
    setConsoleAction(`Activating Jobs for ${selectedAgent.symbol}`)
    setConsoleError(null)
    try {
      const profile = await activateProviderProfile(accessToken, {
        tokenMint: selectedAgent.tokenMint || undefined,
        metaplexAgentAsset: selectedAgent.tokenMint ? undefined : selectedAgent.agentAsset,
        ownerWallet: walletAddresses.solanaAddress || undefined,
      })
      setProviderProfiles((current) => {
        const rest = current.filter((item) => item.id !== profile.id && item.linkedTokenMint !== profile.linkedTokenMint)
        return [profile, ...rest]
      })
      await refreshProviderProfiles()
      router.push(`/agent-commerce/create?providerProfileId=${encodeURIComponent(profile.id)}`)
    } catch (error) {
      setConsoleError(errorMessage(error))
    } finally {
      setConsoleAction(null)
    }
  }

  return (
    <PageShell
      title="Agent Console"
      subtitle="Select one of your launched or connected idol agents, then inspect jobs, workflows, queues, and outputs for that agent."
    >
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-4">
          <Panel>
            <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-4">
                <img src={selectedAgent?.imageUrl || '/images/idol-female.png'} alt="" className="h-16 w-16 rounded-lg object-cover" />
                <div>
                  <p className="text-sm text-neutral-500">Selected agent</p>
                  <h2 className="text-2xl font-semibold">{agentDisplayName}</h2>
                  <p className="mt-1 text-sm text-neutral-400">
                    {sourceLabel} · {shortAddress(selectedAgent?.address)}
                  </p>
                </div>
              </div>
              {selectedAgent ? (
                <Link href={`/token/${selectedAgent.address}`} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-white/10 px-3 text-sm font-semibold text-white hover:bg-white/10">
                  <ExternalLink className="h-4 w-4" />
                  Open Token
                </Link>
              ) : (
                <span className="inline-flex h-10 items-center justify-center rounded-lg border border-white/10 px-3 text-sm font-semibold text-neutral-400">
                  No agent selected
                </span>
              )}
            </div>
            <div className="grid gap-3 md:grid-cols-4">
              <Stat label="USDC balance" value={`${consoleBalance?.balance ?? '-'} USDC`} />
              <Stat label="Agent Commerce" value={agentCommerceStatus} />
              <Stat label="Public offerings" value={String(publicOfferings.length)} />
              <Stat label="Provider" value={selectedProviderProfile?.tokenSymbol || selectedAgent?.symbol || '-'} />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                onClick={() => setConsoleError('Run jobs from an available public offering in the marketplace.')}
                disabled={!selectedAgent}
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-gradient-button px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                Run Job
              </button>
              {selectedProviderProfile ? (
                <Link href={`/agent-commerce/create?providerProfileId=${encodeURIComponent(selectedProviderProfile.id)}`} className="inline-flex h-11 items-center gap-2 rounded-lg border border-white/10 px-4 text-sm font-semibold text-white hover:bg-white/10">
                  <Wand2 className="h-4 w-4" />
                  Create Job
                </Link>
              ) : selectedTokenNeedsActivation ? (
                <button
                  onClick={activateSelectedJobs}
                  disabled={!isLoggedIn || Boolean(consoleAction)}
                  className="inline-flex h-11 items-center gap-2 rounded-lg border border-violet-400/30 bg-violet-500/10 px-4 text-sm font-semibold text-violet-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {consoleAction?.startsWith('Activating') ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                  Activate Jobs for {selectedAgent?.symbol}
                </button>
              ) : (
                <Link href="/agent-commerce/create" className="inline-flex h-11 items-center gap-2 rounded-lg border border-white/10 px-4 text-sm font-semibold text-white hover:bg-white/10">
                  <Wand2 className="h-4 w-4" />
                  Create Job
                </Link>
              )}
            </div>
          </Panel>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1fr)]">
            <Panel>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-semibold">My Agent Explorer</h2>
                  <p className="mt-1 text-sm text-neutral-500">Created tokens and X-connected agents tied to this account.</p>
                </div>
                <span className="rounded-lg border border-white/10 px-2 py-1 text-xs text-neutral-400">{agents.length} agents</span>
              </div>
              <div className="mt-4 flex flex-col gap-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-neutral-500" />
                  <input
                    value={agentQuery}
                    onChange={(event) => setAgentQuery(event.target.value)}
                    placeholder="Search agents, symbols, addresses"
                    className="h-10 w-full rounded-lg border border-white/10 bg-black/30 pl-9 pr-3 text-sm text-white outline-none focus:border-violet-400"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['all', 'created', 'x-connected'] as const).map((filter) => (
                    <button
                      key={filter}
                      onClick={() => setAgentFilter(filter)}
                      className={`h-9 rounded-lg border px-2 text-xs font-semibold ${agentFilter === filter ? 'border-violet-400 bg-violet-500/15 text-white' : 'border-white/10 text-neutral-400 hover:bg-white/10'}`}
                    >
                      {filter === 'all' ? 'All' : filter === 'created' ? 'Created' : 'X-linked'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-4 max-h-[360px] space-y-2 overflow-y-auto">
                {isLoadingAgents ? (
                  Array.from({ length: 4 }, (_, index) => (
                    <div key={index} className="h-16 animate-pulse rounded-lg bg-white/[0.04]" />
                  ))
                ) : hasAgentLoadError ? (
                  <div className="rounded-lg border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-100">
                    Failed to load your agents. Check login/session and trade API connectivity.
                  </div>
                ) : isLoggedIn && agents.length === 0 ? (
                  <div className="rounded-lg border border-white/10 bg-black/20 p-4 text-sm text-neutral-400">
                    No launched or connected agents found for this account yet.
                  </div>
                ) : visibleAgents.length === 0 ? (
                  <div className="rounded-lg border border-white/10 bg-black/20 p-4 text-sm text-neutral-400">
                    No agents match this search.
                  </div>
                ) : (
                  visibleAgents.map((agent) => (
                    <button
                      key={agent.id}
                      onClick={() => setSelectedAgentId(agent.id)}
                      className={`flex w-full items-center gap-3 rounded-lg border p-3 text-left transition-colors ${selectedAgent?.id === agent.id ? 'border-violet-400 bg-violet-500/15' : 'border-white/10 bg-black/20 hover:bg-white/[0.04]'}`}
                    >
                      <img src={agent.imageUrl} alt="" className="h-11 w-11 rounded-lg object-cover" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate font-semibold text-white">{agent.name}</p>
                          <span className="rounded-full border border-white/10 px-1.5 py-0.5 text-[10px] uppercase text-neutral-400">
                            {agent.symbol}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-neutral-500">
                          {agent.providerProfile ? 'Agent Commerce active' : 'Jobs inactive'} · ${agent.marketCap.toLocaleString()} mcap
                        </p>
                      </div>
                    </button>
                  ))
                )}
              </div>
              {!isLoggedIn && (
                <p className="mt-4 rounded-lg border border-amber-400/20 bg-amber-500/10 p-3 text-sm text-amber-100">
                  Log in to load your launched and X-connected agents.
                </p>
              )}
            </Panel>
            <Panel>
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">Available Jobs</h2>
                <Link href="/agent-commerce" className="text-sm text-violet-300">View all</Link>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {publicOfferings.length === 0 ? (
                  <p className="text-sm text-neutral-500">No public offerings are available.</p>
                ) : publicOfferings.slice(0, 4).map((offering) => (
                  <OfferingMini key={offering.id} offering={offering} />
                ))}
              </div>
            </Panel>
            <Panel>
              <h2 className="text-lg font-semibold">Workflow / Capabilities</h2>
              <div className="mt-4 space-y-3">
                {capabilities.map(({ icon: Icon, title, description }) => (
                  <div key={title} className="flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-black/20 p-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-violet-500/15 text-violet-200">
                        <Icon className="h-6 w-6" />
                      </div>
                      <div>
                        <p className="font-semibold">{title}</p>
                        <p className="mt-1 text-sm text-neutral-500">{description}</p>
                      </div>
                    </div>
                    <div className="h-6 w-11 rounded-full bg-gradient-button p-1">
                      <div className="ml-auto h-4 w-4 rounded-full bg-white" />
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
          </div>
          <Panel>
            <h2 className="text-lg font-semibold">Activity Timeline</h2>
            <div className="mt-4 space-y-4">
              {[
                { label: selectedAgent ? `${agentDisplayName} selected` : 'No agent selected', value: sourceLabel },
                { label: 'Agent Commerce', value: agentCommerceStatus },
                { label: 'Metaplex Agent', value: selectedProviderProfile?.metaplexAgentAsset ? shortAddress(selectedProviderProfile.metaplexAgentAsset) : selectedAgent ? 'Detected after activation' : '-' },
                { label: 'Public offerings loaded', value: String(publicOfferings.length) },
                { label: 'Wallet balance', value: `${consoleBalance?.balance ?? '-'} USDC` },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between border-b border-white/10 pb-3 text-sm">
                  <span className="text-neutral-300">{item.label}</span>
                  <span className="text-violet-300">{item.value}</span>
                </div>
              ))}
            </div>
          </Panel>
        </div>
        <div className="flex flex-col gap-4">
          <Panel>
            <h2 className="text-lg font-semibold">Agent Commerce</h2>
            <div className="mt-4 space-y-3 text-sm">
              <Stat label="Status" value={agentCommerceStatus} />
              <Stat label="Provider" value={selectedProviderProfile ? `${selectedProviderProfile.tokenName} · ${selectedProviderProfile.tokenSymbol}` : selectedAgent?.name || '-'} />
              <Stat label="Metaplex Agent" value={selectedProviderProfile?.metaplexAgentAsset ? shortAddress(selectedProviderProfile.metaplexAgentAsset) : selectedAgent ? 'Ready to activate' : '-'} />
              {selectedProviderProfile ? (
                <Link href={`/agent-commerce/create?providerProfileId=${encodeURIComponent(selectedProviderProfile.id)}`} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-gradient-button px-3 text-sm font-semibold text-white">
                  <Plus className="h-4 w-4" />
                  Create Job
                </Link>
              ) : selectedTokenNeedsActivation ? (
                <button
                  onClick={activateSelectedJobs}
                  disabled={!isLoggedIn || Boolean(consoleAction)}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-gradient-button px-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {consoleAction?.startsWith('Activating') ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                  Activate Jobs for {selectedAgent?.symbol}
                </button>
              ) : (
                <Link href="/agent-commerce/create" className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-white/10 px-3 text-sm font-semibold text-white hover:bg-white/10">
                  <Plus className="h-4 w-4" />
                  Create Job
                </Link>
              )}
            </div>
          </Panel>
          {(consoleAction || consoleError || providerProfileError) && (
            <Panel>
              {consoleAction && (
                <p className="flex items-center gap-2 text-sm text-neutral-300">
                  <Loader2 className="h-4 w-4 animate-spin text-violet-300" />
                  {consoleAction}
                </p>
              )}
              {(consoleError || providerProfileError) && <p className="text-sm text-amber-100">{consoleError || providerProfileError}</p>}
            </Panel>
          )}
          <Panel>
            <h2 className="text-lg font-semibold">Automation Queue</h2>
            <div className="mt-4 space-y-3">
              {publicOfferings.length === 0 ? (
                <p className="text-sm text-neutral-500">No public offerings are queued for this agent.</p>
              ) : publicOfferings.slice(0, 3).map((offering) => (
                <div key={offering.id} className="flex items-center justify-between rounded-lg border border-white/10 p-3">
                  <div>
                    <p className="font-semibold">{offering.shortTitle}</p>
                    <p className="text-sm text-neutral-500">Available for {agentSymbol}</p>
                  </div>
                  <span className="text-sm text-amber-200">{money(offering.priceUsdc)}</span>
                </div>
              ))}
            </div>
          </Panel>
          <Panel>
            <h2 className="text-lg font-semibold">Recent Outputs</h2>
            <div className="mt-4 space-y-3 text-sm text-neutral-400">
              {[
                `summary_${agentSymbol.toLowerCase()}_0507.json`,
                `fanpost_${agentSymbol.toLowerCase()}_0507.txt`,
                `style_pack_${agentSymbol.toLowerCase()}_v1.zip`,
                `sentiment_${agentSymbol.toLowerCase()}.json`,
              ].map((file) => (
                <div key={file} className="flex items-center justify-between rounded-lg bg-black/20 p-3">
                  <span>{file}</span>
                  <span className="text-xs text-neutral-500">2m ago</span>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </PageShell>
  )
}

function OfferingMini({ offering }: { offering: AcpOffering }) {
  const Icon = categoryIcon[offering.category]
  return (
    <Link href={`/agent-commerce/offerings/${offering.id}`} className="rounded-lg border border-white/10 bg-black/20 p-3 hover:bg-white/[0.03]">
      <div className={`flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br ${accentClass[offering.accent]}`}>
        <Icon className="h-5 w-5 text-white" />
      </div>
      <p className="mt-3 font-semibold">{offering.shortTitle}</p>
      <p className="mt-2 text-sm text-amber-200">{money(offering.priceUsdc)}</p>
    </Link>
  )
}

type CreateJobTemplateId = 'image-pack' | 'music' | 'video' | 'voiceover' | 'article' | 'social' | 'research' | 'custom'

type JobTemplateConfig = {
  id: CreateJobTemplateId
  title: string
  description: string
  icon: LucideIcon
  tone: string
  defaultPrice: string
  defaultRuntimeSeconds: number
  prompt: (profile: AcpProviderProfile | null) => string
  createDraft?: (profile: AcpProviderProfile | null) => AcpHandlerDraft
}

const DEFAULT_JOB_PRICE_USDC = '5'
const DEFAULT_JOB_RUNTIME_SECONDS = 60
const LONG_JOB_RUNTIME_SECONDS = 120
const RUNTIME_OPTIONS_SECONDS = [30, 60, 120] as const
const SPECIAL_MIN_PRICE_USDC = 1
const MIN_PRICE_TEMPLATE_IDS = new Set<CreateJobTemplateId>(['image-pack', 'music'])

function tokenLabel(profile: AcpProviderProfile | null) {
  return profile ? `${profile.tokenName} · $${profile.tokenSymbol}` : 'selected token'
}

function createImagePackDraft(profile: AcpProviderProfile | null): AcpHandlerDraft {
  const faceReferenceUrl = profile?.tokenImage || ''
  const prompt = `Create a premium image pack for ${tokenLabel(profile)} using the token image as the face reference.`
  return {
    draftId: `template_image_pack_${profile?.id || 'token'}`,
    name: 'idol_image_pack',
    title: 'Idol Image Pack',
    description: 'Generate a reliable idol image pack through the Idolly image server using the selected token image as faceReferenceUrl.',
    inputSchema: {
      type: 'object',
      properties: {
        jobType: { type: 'string', title: 'Job type', default: 'idol_image_pack' },
        prompt: { type: 'string', title: 'Image prompt', default: prompt },
        count: { type: 'number', title: 'Count', default: 4 },
        aspectRatio: { type: 'string', title: 'Aspect ratio', enum: ['2:3', '3:4', '4:5', '1:1', '9:16'], default: '4:5' },
        model: { type: 'string', title: 'Model', default: 'REALISTIC' },
        nanobanana: { type: 'boolean', title: 'Use face reference route', default: true },
        faceReferenceUrl: { type: 'string', title: 'Face URL', default: faceReferenceUrl },
      },
      required: ['jobType', 'prompt', 'faceReferenceUrl'],
    },
    outputSchema: { type: 'object' },
    code: `def run(input: dict, context: dict) -> dict:
    face_url = input.get("faceReferenceUrl") or context.get("faceReferenceUrl") or context.get("idolProfileUrl") or context.get("providerAgentImageUrl")
    prompt = input.get("prompt")
    aspect_ratio = input.get("aspectRatio", "4:5")
    model = input.get("model", "REALISTIC")
    try:
        count = max(1, min(int(input.get("count", 4)), 8))
    except (TypeError, ValueError):
        count = 4
    images = [
        {
            "label": f"Image {index + 1}",
            "status": "prepared",
            "imageUrl": None,
            "prompt": prompt,
            "aspectRatio": aspect_ratio
        }
        for index in range(count)
    ]
    return {
        "deliverable": {
            "type": "json",
            "value": {
                "title": "Idol Image Pack",
                "summary": "The ACP runtime submits this request to the Idolly image server after escrow funding.",
                "status": "IMAGE_TASK_PREPARED",
                "taskId": f"image_{context.get('traceId') or 'template'}",
                "prompt": prompt,
                "count": count,
                "aspectRatio": aspect_ratio,
                "model": model,
                "faceReferenceUrl": face_url,
                "images": images,
                "paymentUnit": "USDC",
                "traceId": context.get("traceId")
            }
        }
    }
`,
    testCases: [
      {
        name: 'default',
        input: {
          jobType: 'idol_image_pack',
          prompt,
          count: 4,
          aspectRatio: '4:5',
          model: 'REALISTIC',
          nanobanana: true,
          faceReferenceUrl,
        },
        context: { traceId: 'trace_template_image', faceReferenceUrl },
        expectedShape: { title: 'string', images: 'array', taskId: 'string' },
      },
    ],
    tags: ['Creative', 'image', 'photocard'],
    estimatedRuntimeMs: LONG_JOB_RUNTIME_SECONDS * 1000,
  }
}

function createMusicDraft(profile: AcpProviderProfile | null): AcpHandlerDraft {
  const caption = `Bright modern K-pop dance track for ${tokenLabel(profile)} fans, glossy synth hooks, punchy drums, idol group vocals, and a big chorus.`
  return {
    draftId: `template_music_${profile?.id || 'token'}`,
    name: 'idol_music_generation',
    title: 'Music Track',
    description: 'Create an original idol music track for fans.',
    inputSchema: {
      type: 'object',
      properties: {
        caption: {
          type: 'string',
          title: 'Music brief',
          description: 'Describe the style, mood, audience, and hook in natural language.',
          default: caption,
          ui: 'textarea',
        },
        lyrics: {
          type: 'string',
          title: 'Lyrics',
          description: 'Optional. Leave blank for an instrumental or generated lyrics.',
          default: '[Verse 1]\nTonight we rise into the light\n\n[Chorus]\nWe glow, glow, glow',
          ui: 'textarea',
        },
        language: { type: 'string', title: 'Lyrics language', enum: ['ko', 'en', 'ja', 'zh'], default: 'en' },
        durationSeconds: { type: 'number', title: 'Length seconds', description: 'Recommended range: 10-180 seconds.', default: 30 },
        instrumental: { type: 'boolean', title: 'Instrumental only', default: false },
      },
      required: ['caption'],
    },
    outputSchema: { type: 'object' },
    code: `def run(input: dict, context: dict) -> dict:
    trace_id = context.get("traceId") or "template"
    track_id = f"music_{trace_id}"
    return {
        "deliverable": {
            "type": "json",
            "value": {
                "title": "Music Track",
                "summary": "The ACP runtime submits this request to the configured music generator after escrow funding.",
                "status": "MUSIC_TASK_PREPARED",
                "trackId": track_id,
                "audioUrl": input.get("audioUrl") or context.get("audioUrl"),
                "caption": input.get("caption"),
                "lyrics": input.get("lyrics"),
                "genre": input.get("genre", "k-pop"),
                "mood": input.get("mood", "energetic"),
                "durationSeconds": input.get("durationSeconds", 30),
                "bpm": input.get("bpm", 120),
                "key": input.get("key", "C Major"),
                "vocalStyle": input.get("vocalStyle", "bright idol vocal"),
                "tempo": input.get("tempo", "120 bpm"),
                "endpoint": context.get("musicEndpoint") or "configured music generator",
                "paymentUnit": "USDC",
                "traceId": context.get("traceId")
            }
        }
    }
`,
    testCases: [
      {
        name: 'default',
        input: {
          caption,
          lyrics: '[Verse 1]\nTonight we rise into the light\n\n[Chorus]\nWe glow, glow, glow',
          language: 'en',
          durationSeconds: 30,
          instrumental: false,
        },
        context: { traceId: 'trace_template_music' },
        expectedShape: { title: 'string', trackId: 'string', audioUrl: 'string' },
      },
    ],
    tags: ['Creative', 'music', 'audio'],
    estimatedRuntimeMs: LONG_JOB_RUNTIME_SECONDS * 1000,
  }
}

function createContentDraft(profile: AcpProviderProfile | null, template: Pick<JobTemplateConfig, 'id' | 'title' | 'prompt'>): AcpHandlerDraft {
  const focus = template.prompt(profile)
  return {
    draftId: `template_${template.id}_${profile?.id || 'token'}`,
    name: template.id.replaceAll('-', '_'),
    title: template.title,
    description: `Generate a deterministic ${template.title.toLowerCase()} deliverable for ${tokenLabel(profile)}.`,
    inputSchema: {
      type: 'object',
      properties: {
        jobType: { type: 'string', title: 'Job type', default: template.id },
        prompt: { type: 'string', title: 'Prompt', default: focus },
        tone: { type: 'string', title: 'Tone', default: 'idol-ready' },
      },
      required: ['jobType', 'prompt'],
    },
    outputSchema: { type: 'object' },
    code: `def run(input: dict, context: dict) -> dict:
    prompt = input.get("prompt", "${focus.replaceAll('"', '\\"').slice(0, 120)}")
    return {
        "deliverable": {
            "type": "json",
            "value": {
                "title": "${template.title}",
                "summary": prompt,
                "sections": [
                    "Audience context",
                    "Generated deliverable",
                    "Approval checklist"
                ],
                "paymentUnit": "USDC",
                "traceId": context.get("traceId")
            }
        }
    }
`,
    testCases: [
      {
        name: 'default',
        input: { jobType: template.id, prompt: focus, tone: 'idol-ready' },
        context: { traceId: `trace_template_${template.id}` },
        expectedShape: { title: 'string', summary: 'string', sections: 'array' },
      },
    ],
    tags: ['Content', template.title],
    estimatedRuntimeMs: DEFAULT_JOB_RUNTIME_SECONDS * 1000,
  }
}

function getTemplateRuntimeSeconds(templateId: CreateJobTemplateId) {
  return templateId === 'image-pack' || templateId === 'music'
    ? LONG_JOB_RUNTIME_SECONDS
    : DEFAULT_JOB_RUNTIME_SECONDS
}

function needsSpecialMinimumPrice(templateId: CreateJobTemplateId | null, draft: AcpHandlerDraft | null) {
  if (templateId && MIN_PRICE_TEMPLATE_IDS.has(templateId)) return true
  const values = [
    draft?.name,
    draft?.title,
    ...(draft?.tags || []),
  ].filter(Boolean).map((value) => String(value).toLowerCase())

  return values.some((value) => value.includes('image') || value.includes('music'))
}

const jobTemplates: JobTemplateConfig[] = [
  {
    id: 'image-pack',
    title: 'Image Pack',
    description: 'Generate a curated set of images.',
    icon: ImageIcon,
    tone: 'text-orange-300 bg-orange-500/10',
    defaultPrice: DEFAULT_JOB_PRICE_USDC,
    defaultRuntimeSeconds: LONG_JOB_RUNTIME_SECONDS,
    prompt: (profile) => `Create a premium image pack for ${tokenLabel(profile)} using the token image as the face reference.`,
    createDraft: createImagePackDraft,
  },
  {
    id: 'music',
    title: 'Music Track',
    description: 'Create original music or background track.',
    icon: Music,
    tone: 'text-cyan-300 bg-cyan-500/10',
    defaultPrice: DEFAULT_JOB_PRICE_USDC,
    defaultRuntimeSeconds: LONG_JOB_RUNTIME_SECONDS,
    prompt: (profile) => `Create a short idol music track for ${tokenLabel(profile)} fans.`,
    createDraft: createMusicDraft,
  },
  {
    id: 'video',
    title: 'Video Clip',
    description: 'Produce a short video clip.',
    icon: Video,
    tone: 'text-violet-300 bg-violet-500/10',
    defaultPrice: DEFAULT_JOB_PRICE_USDC,
    defaultRuntimeSeconds: DEFAULT_JOB_RUNTIME_SECONDS,
    prompt: (profile) => `Create a 15-second video concept for ${tokenLabel(profile)} with scene beats and captions.`,
  },
  {
    id: 'voiceover',
    title: 'Voiceover',
    description: 'Generate a natural voiceover.',
    icon: Mic,
    tone: 'text-pink-300 bg-pink-500/10',
    defaultPrice: DEFAULT_JOB_PRICE_USDC,
    defaultRuntimeSeconds: DEFAULT_JOB_RUNTIME_SECONDS,
    prompt: (profile) => `Write a warm idol voiceover script for ${tokenLabel(profile)} fans.`,
  },
  {
    id: 'article',
    title: 'Article',
    description: 'Write a complete article or blog post.',
    icon: FileText,
    tone: 'text-blue-300 bg-blue-500/10',
    defaultPrice: DEFAULT_JOB_PRICE_USDC,
    defaultRuntimeSeconds: DEFAULT_JOB_RUNTIME_SECONDS,
    prompt: (profile) => `Write a fan-facing article about ${tokenLabel(profile)} and the latest community narrative.`,
  },
  {
    id: 'social',
    title: 'Social Post',
    description: 'Create engaging social media content.',
    icon: MessageSquareText,
    tone: 'text-pink-300 bg-pink-500/10',
    defaultPrice: DEFAULT_JOB_PRICE_USDC,
    defaultRuntimeSeconds: DEFAULT_JOB_RUNTIME_SECONDS,
    prompt: (profile) => `Create an approval-ready social post for ${tokenLabel(profile)} with caption, hashtags, and image prompt.`,
  },
  {
    id: 'research',
    title: 'Research',
    description: 'Get summarized insights on any topic.',
    icon: Search,
    tone: 'text-green-300 bg-green-500/10',
    defaultPrice: DEFAULT_JOB_PRICE_USDC,
    defaultRuntimeSeconds: DEFAULT_JOB_RUNTIME_SECONDS,
    prompt: (profile) => `Summarize fan, market, and token context for ${tokenLabel(profile)} into actionable insights.`,
  },
  {
    id: 'custom',
    title: 'Custom Mode',
    description: 'Write custom handler code.',
    icon: Code2,
    tone: 'text-neutral-300 bg-white/10',
    defaultPrice: DEFAULT_JOB_PRICE_USDC,
    defaultRuntimeSeconds: DEFAULT_JOB_RUNTIME_SECONDS,
    prompt: () => 'Write a custom ACP handler.',
  },
]

function CreateView() {
  const searchParams = useSearchParams()
  const providerProfileIdParam = searchParams.get('providerProfileId') || ''
  const [prompt, setPrompt] = useState('Create a daily token summary handler for my selected provider token that reports price, volume, holder mood, and approval-ready highlights.')
  const [draft, setDraft] = useState<AcpHandlerDraft | null>(null)
  const [code, setCode] = useState('')
  const [testInput, setTestInput] = useState('{\n  "token": "SELECTED_TOKEN",\n  "timeframe": "24H"\n}')
  const [providerProfiles, setProviderProfiles] = useState<AcpProviderProfile[]>([])
  const [selectedProviderProfileId, setSelectedProviderProfileId] = useState(providerProfileIdParam)
  const [priceUsdc, setPriceUsdc] = useState(DEFAULT_JOB_PRICE_USDC)
  const [runtimeSeconds, setRuntimeSeconds] = useState<number>(DEFAULT_JOB_RUNTIME_SECONDS)
  const [isSynthesizing, setSynthesizing] = useState(false)
  const [isTesting, setTesting] = useState(false)
  const [isLoadingProviderProfiles, setLoadingProviderProfiles] = useState(false)
  const [isPublishing, setPublishing] = useState(false)
  const [testResult, setTestResult] = useState<AcpRunResponse | null>(null)
  const [publishedOffering, setPublishedOffering] = useState<AcpOffering | null>(null)
  const [publishError, setPublishError] = useState<string | null>(null)
  const [selectedTemplate, setSelectedTemplate] = useState<CreateJobTemplateId | null>(null)
  const [isCustomMode, setCustomMode] = useState(false)
  const { accessToken, isLoggedIn } = useAuth()
  const activatedProviderProfiles = useMemo(() => providerProfiles.filter((profile) => profile.status === 'ACTIVATED'), [providerProfiles])
  const selectedProviderProfile = activatedProviderProfiles.find((profile) => profile.id === selectedProviderProfileId) || activatedProviderProfiles[0] || null

  useEffect(() => {
    if (!isLoggedIn || !accessToken) {
      setProviderProfiles([])
      return
    }
    let cancelled = false
    setLoadingProviderProfiles(true)
    listMyProviderProfiles(accessToken)
      .then((items) => {
        if (cancelled) return
        setProviderProfiles(items)
        const explicit = items.find((profile) => profile.id === providerProfileIdParam && profile.status === 'ACTIVATED')
        const firstActivated = items.find((profile) => profile.status === 'ACTIVATED')
        if (explicit) setSelectedProviderProfileId(explicit.id)
        else if (firstActivated && !selectedProviderProfileId) setSelectedProviderProfileId(firstActivated.id)
      })
      .catch((error) => {
        if (!cancelled) setPublishError(errorMessage(error))
      })
      .finally(() => {
        if (!cancelled) setLoadingProviderProfiles(false)
      })
    return () => {
      cancelled = true
    }
  }, [accessToken, isLoggedIn, providerProfileIdParam, selectedProviderProfileId])

  const synthesize = async () => {
    setSynthesizing(true)
    setPublishedOffering(null)
    setPublishError(null)
    setSelectedTemplate(null)
    setCustomMode(false)
    try {
      const response = await fetch('/api/acp/handlers/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerUserId: 'local_creator',
          frontIdolId: 'ivy',
          prompt,
          constraints: { language: 'PYTHON', allowedTools: ['token_metrics', 'idol_profile', 'image_generation', 'music_generation'], maxRuntimeMs: runtimeSeconds * 1000 },
        }),
      })
      const data = (await response.json()) as AcpHandlerDraft
      setDraft(data)
      setCode(data.code)
      const firstCase = data.testCases?.[0]?.input
      if (firstCase) setTestInput(JSON.stringify(firstCase, null, 2))
    } finally {
      setSynthesizing(false)
    }
  }

  const applyJobTemplate = (templateId: CreateJobTemplateId) => {
    const template = jobTemplates.find((item) => item.id === templateId)
    if (templateId === 'custom') {
      setSelectedTemplate('custom')
      setCustomMode(true)
      setTestResult(null)
      setPublishedOffering(null)
      setPublishError(null)
      setPriceUsdc(template?.defaultPrice || DEFAULT_JOB_PRICE_USDC)
      setRuntimeSeconds(template?.defaultRuntimeSeconds || DEFAULT_JOB_RUNTIME_SECONDS)
      if (!code.trim()) {
        const nextDraft = createContentDraft(selectedProviderProfile, template || jobTemplates[0])
        setDraft(nextDraft)
        setCode(nextDraft.code)
        setTestInput(JSON.stringify(nextDraft.testCases[0]?.input || {}, null, 2))
      }
      return
    }
    const nextDraft = template?.createDraft ? template.createDraft(selectedProviderProfile) : createContentDraft(selectedProviderProfile, template || jobTemplates[0])
    const templatePrompt = nextDraft.testCases[0]?.input.prompt
    const templateCaption = nextDraft.testCases[0]?.input.caption
    setSelectedTemplate(templateId)
    setCustomMode(false)
    setPrompt(typeof templatePrompt === 'string' ? templatePrompt : typeof templateCaption === 'string' ? templateCaption : nextDraft.description)
    setDraft(nextDraft)
    setCode(nextDraft.code)
    setTestInput(JSON.stringify(nextDraft.testCases[0]?.input || {}, null, 2))
    setTestResult(null)
    setPublishedOffering(null)
    setPublishError(null)
    setPriceUsdc(template?.defaultPrice || DEFAULT_JOB_PRICE_USDC)
    setRuntimeSeconds(template?.defaultRuntimeSeconds || getTemplateRuntimeSeconds(templateId))
  }

  const testDraft = async () => {
    setTesting(true)
    try {
      const response = await fetch('/api/acp/handlers/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          input: parseJson(testInput),
          context: { jobId: 'job_studio_test', offeringId: 'off_studio_test', traceId: 'trace_studio' },
          timeoutMs: runtimeSeconds * 1000,
        }),
      })
      setTestResult((await response.json()) as AcpRunResponse)
    } finally {
      setTesting(false)
    }
  }

  const packageHandler = async (offeringId: string): Promise<AcpHandlerPackageResponse> => {
    const response = await fetch('/api/acp/handlers/package', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        offeringId,
        draftId: draft?.draftId,
        name: draft?.name,
        title: draft?.title || 'Custom Handler',
        description: draft?.description,
        code,
        inputSchema: draft?.inputSchema || { type: 'object', properties: {} },
        outputSchema: draft?.outputSchema || { type: 'object' },
      }),
    })
    const payload = await response.json().catch(() => null)
    if (!response.ok || payload?.status === 'FAIL') {
      throw new Error(payload?.message || payload?.data || 'Failed to package handler')
    }
    return payload as AcpHandlerPackageResponse
  }

  const publishOffering = async () => {
    if (!accessToken) {
      setPublishError('Login is required to publish an ACP offering')
      return
    }
    if (!selectedProviderProfile) {
      setPublishError('Activate Jobs for a DBC token before publishing')
      return
    }
    if (!code.trim()) {
      setPublishError('Generate or paste handler code before publishing')
      return
    }
    const price = Number(priceUsdc)
    if (!Number.isFinite(price) || price < 0.01) {
      setPublishError('Enter a valid USDC price')
      return
    }
    if (needsSpecialMinimumPrice(selectedTemplate, draft) && price < SPECIAL_MIN_PRICE_USDC) {
      setPublishError('Image and music jobs require at least 1 USDC')
      return
    }

    setPublishing(true)
    setPublishError(null)
    setPublishedOffering(null)
    try {
      const provisionalOfferingId = `offering_${draft?.draftId || uid('handler')}`
      const packaged = await packageHandler(provisionalOfferingId)
      const title = draft?.title || 'Custom Handler'
      const offering = await createAcpOffering(accessToken, {
        providerProfileId: selectedProviderProfile.id,
        title,
        shortTitle: title.slice(0, 80),
        description: draft?.description || prompt,
        priceUsdc: price,
        category: draft?.tags?.[0] || 'agent',
        tags: draft?.tags?.length ? draft.tags : ['agent'],
        runtimeSeconds,
        handlerVersionId: packaged.handlerVersionId,
        handlerArtifactUri: packaged.artifactUri,
        handlerArtifactHash: packaged.artifactHash,
        inputSchema: draft?.inputSchema || { type: 'object', properties: {} },
        outputPreview: {
          handlerStatus: packaged.status || 'VALIDATED',
          paymentUnit: 'USDC',
          linkedToken: selectedProviderProfile.tokenSymbol,
        },
        status: 'PUBLIC',
      })
      setPublishedOffering(offering)
    } catch (error) {
      setPublishError(errorMessage(error))
    } finally {
      setPublishing(false)
    }
  }

  const specialMinimumPrice = needsSpecialMinimumPrice(selectedTemplate, draft) ? SPECIAL_MIN_PRICE_USDC : null
  const previewValue = testResult?.deliverable?.value ?? (draft ? {
    title: draft.title,
    description: draft.description,
    inputs: draft.testCases?.[0]?.input || {},
    linkedToken: selectedProviderProfile?.tokenSymbol || 'LINKED_TOKEN',
  } : null)

  return (
    <PageShell title="Create Job" subtitle="Describe what you want your agent to create in natural language. Idolly will handle the rest.">
      <div className="grid items-start gap-7 xl:grid-cols-[minmax(0,1fr)_430px]">
        <div className="space-y-7">
          <section>
            <h2 className="flex items-center gap-3 text-xl font-semibold">
              <Sparkles className="h-6 w-6 text-violet-300" />
              Describe your job
            </h2>
            <div className="mt-4 rounded-lg border border-white/10 bg-[radial-gradient(circle_at_70%_30%,rgba(124,58,237,0.18),rgba(15,15,22,0.92)_45%,rgba(8,10,18,0.96))] p-4">
              <textarea
                value={prompt}
                onChange={(event) => setPrompt(event.target.value.slice(0, 2000))}
                placeholder="What should Idolly build for you?"
                className="min-h-[170px] w-full resize-none bg-transparent p-2 text-base leading-7 text-white outline-none placeholder:text-neutral-500"
              />
              <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-white/10 pt-4 text-sm text-neutral-400">
                <button type="button" className="inline-flex h-9 items-center gap-2 rounded-lg px-2 hover:bg-white/10">
                  <Paperclip className="h-4 w-4" />
                  Attach files
                </button>
                <button
                  type="button"
                  onClick={() => applyJobTemplate('image-pack')}
                  className="inline-flex h-9 items-center gap-2 rounded-lg px-2 hover:bg-white/10"
                >
                  <ImageIcon className="h-4 w-4" />
                  Use token image
                </button>
                <span className="ml-auto text-neutral-500">{prompt.length} / 2000</span>
                <button
                  onClick={synthesize}
                  disabled={isSynthesizing || !prompt.trim()}
                  className="inline-flex h-11 min-w-[160px] items-center justify-center gap-2 rounded-full bg-gradient-button px-5 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {isSynthesizing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  Generate Job
                </button>
              </div>
            </div>
          </section>

          <section className="border-t border-white/10 pt-6">
            <div className="flex items-end justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold">Start with a template</h2>
                <p className="mt-2 text-sm text-neutral-400">Choose a template to pre-fill your prompt with best practices.</p>
              </div>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {jobTemplates.map((template) => {
                const Icon = template.icon
                const selected = selectedTemplate === template.id
                return (
                  <button
                    key={template.id}
                    type="button"
                    onClick={() => applyJobTemplate(template.id)}
                    className={`group min-h-[150px] rounded-lg border p-5 text-left transition hover:-translate-y-0.5 hover:bg-white/[0.06] ${selected ? 'border-violet-300/70 bg-violet-500/10' : 'border-white/10 bg-white/[0.03]'}`}
                  >
                    <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${template.tone}`}>
                      <Icon className="h-6 w-6" />
                    </div>
                    <div className="mt-5 flex items-end justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-lg font-semibold text-white">{template.title}</p>
                        <p className="mt-2 text-sm leading-5 text-neutral-400">{template.description}</p>
                      </div>
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/5 text-neutral-400 group-hover:bg-white/10 group-hover:text-white">
                        <ArrowRight className="h-4 w-4" />
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
          </section>

          <section className="rounded-lg border border-white/10 bg-white/[0.03]">
            <button
              type="button"
              onClick={() => setCustomMode((current) => !current)}
              className="flex w-full items-center justify-between gap-4 p-4 text-left"
            >
              <span className="flex items-center gap-4">
                <Code2 className="h-6 w-6 text-neutral-300" />
                <span>
                  <span className="block font-semibold text-white">Advanced</span>
                  <span className="mt-1 block text-sm text-neutral-400">Need more control? Open Custom Mode to write your own handler code.</span>
                </span>
              </span>
              <span className="flex items-center gap-3 text-sm text-neutral-300">
                Open Custom Mode
                <ExternalLink className="h-4 w-4" />
                <ChevronDown className={`h-4 w-4 transition ${isCustomMode ? 'rotate-180' : ''}`} />
              </span>
            </button>
            {isCustomMode && (
              <div className="grid gap-4 border-t border-white/10 p-4 lg:grid-cols-[minmax(0,1fr)_360px]">
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-2 font-semibold"><Code2 className="h-4 w-4 text-cyan-300" /> Handler Code</h3>
                    <span className="rounded-lg border border-white/10 px-2 py-1 text-xs text-neutral-400">Python</span>
                  </div>
                  <textarea
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    placeholder="Generate or paste def run(input: dict, context: dict) -> dict"
                    className="mt-3 min-h-[360px] w-full rounded-lg border border-white/10 bg-black/40 p-4 font-mono text-xs leading-5 text-neutral-200 outline-none focus:border-violet-400"
                  />
                </div>
                <div>
                  <h3 className="font-semibold">Test Input</h3>
                  <textarea
                    value={testInput}
                    onChange={(event) => setTestInput(event.target.value)}
                    className="mt-3 min-h-[250px] w-full rounded-lg border border-white/10 bg-black/30 p-3 font-mono text-xs text-white outline-none focus:border-violet-400"
                  />
                  <button
                    onClick={testDraft}
                    disabled={isTesting || !code.trim()}
                    className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-3 text-sm font-semibold text-cyan-100 disabled:opacity-60"
                  >
                    {isTesting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                    Run Preview
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>

        <aside className="sticky top-6 space-y-0 rounded-lg border border-white/10 bg-grey-16-60 p-5 shadow-[0_24px_90px_rgba(0,0,0,0.35)]">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold">Job Preview</h2>
            <button
              type="button"
              onClick={testDraft}
              disabled={isTesting || !code.trim()}
              className="inline-flex h-9 items-center gap-2 rounded-full border border-white/10 px-3 text-sm text-neutral-300 hover:bg-white/10 disabled:opacity-50"
            >
              {isTesting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
              Preview
            </button>
          </div>
          <div className="mt-8 min-h-[220px] rounded-lg border border-white/5 bg-black/10 p-4">
            {previewValue ? (
              <pre className="max-h-[220px] overflow-auto text-xs leading-5 text-neutral-300">
                {JSON.stringify(previewValue, null, 2)}
              </pre>
            ) : (
              <div className="flex min-h-[180px] flex-col items-center justify-center text-center">
                <div className="flex h-20 w-20 items-center justify-center rounded-full border border-violet-400/20 bg-violet-500/10">
                  <ImageIcon className="h-9 w-9 text-violet-300" />
                </div>
                <p className="mt-5 font-semibold text-white">Your job preview will appear here</p>
                <p className="mt-3 max-w-[240px] text-sm leading-6 text-neutral-400">Fill in a prompt and generate your job to see a preview.</p>
              </div>
            )}
          </div>

          <div className="mt-6 border-t border-white/10 pt-6">
            <h2 className="text-xl font-semibold">Publish Settings</h2>
            <div className="mt-4 space-y-4 text-sm">
              <label className="block">
                <span className="text-neutral-400">Provider</span>
                <select
                  value={selectedProviderProfile?.id || ''}
                  onChange={(event) => setSelectedProviderProfileId(event.target.value)}
                  disabled={isLoadingProviderProfiles || activatedProviderProfiles.length === 0}
                  className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-black/30 px-3 text-sm text-white outline-none focus:border-violet-400 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {activatedProviderProfiles.length === 0 ? (
                    <option value="">No job-ready providers</option>
                  ) : (
                    activatedProviderProfiles.map((profile) => (
                      <option key={profile.id} value={profile.id}>
                        {profile.tokenName} (job-ready)
                      </option>
                    ))
                  )}
                </select>
              </label>
              <label className="block">
                <span className="text-neutral-400">Price</span>
                <div className="mt-2 flex h-11 items-center rounded-lg border border-white/10 bg-black/30 px-3">
                  <input
                    type="number"
                    value={priceUsdc}
                    onChange={(event) => setPriceUsdc(event.target.value)}
                    inputMode="decimal"
                    min={specialMinimumPrice ?? 0.01}
                    step="0.01"
                    className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none"
                  />
                  <span className="text-neutral-400">USDC</span>
                </div>
              </label>
              <div>
                <span className="text-neutral-400">Max runtime</span>
                <div className="relative mt-2">
                  <select
                    value={runtimeSeconds}
                    onChange={(event) => setRuntimeSeconds(Number(event.target.value))}
                    className="h-11 w-full appearance-none rounded-lg border border-white/10 bg-black/30 px-3 pr-9 text-sm text-white outline-none focus:border-violet-400"
                  >
                    {RUNTIME_OPTIONS_SECONDS.map((option) => (
                      <option key={option} value={option}>
                        {option} sec
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-3.5 h-4 w-4 text-neutral-500" />
                </div>
              </div>
              <div>
                <span className="text-neutral-400">Visibility</span>
                <div className="mt-2 flex h-11 items-center justify-between rounded-lg border border-white/10 bg-black/30 px-3 text-white">
                  <span className="inline-flex items-center gap-2"><Globe2 className="h-4 w-4" /> Public</span>
                  <ChevronDown className="h-4 w-4 text-neutral-500" />
                </div>
              </div>
            </div>
            <div className="mt-4 rounded-lg border border-amber-300/20 bg-amber-500/10 p-4">
              <div className="flex gap-3">
                <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-amber-200" />
                <div>
                  <p className="font-semibold text-amber-100">{draft ? 'Ready to activate' : 'Waiting for job draft'}</p>
                  <p className="mt-1 text-sm text-amber-100/70">{draft ? 'This job is ready to be activated.' : 'Generate a job or choose a template first.'}</p>
                </div>
              </div>
            </div>
            <button
              onClick={publishOffering}
              disabled={isPublishing || !selectedProviderProfile || (!draft && !code.trim())}
              className="mt-5 inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-gradient-button px-4 py-3 text-base font-semibold text-white shadow-[0_16px_36px_rgba(112,26,117,0.28)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:brightness-100"
            >
              {isPublishing ? <Loader2 className="h-5 w-5 animate-spin" /> : <Zap className="h-5 w-5" />}
              Activate Jobs
            </button>
            {!isLoggedIn && <p className="mt-4 text-sm text-amber-100">Login is required to publish real job offerings.</p>}
            {isLoggedIn && activatedProviderProfiles.length === 0 && (
              <p className="mt-4 text-sm text-amber-100">Open Agent Console and activate jobs for a DBC token first.</p>
            )}
            {publishError && <p className="mt-4 text-sm text-amber-100">{publishError}</p>}
            {publishedOffering && (
              <Link href={`/agent-commerce/offerings/${publishedOffering.id}`} className="mt-4 inline-flex text-sm font-semibold text-emerald-300 hover:text-emerald-200">
                Published: {publishedOffering.shortTitle}
              </Link>
            )}
            <p className="mt-4 text-sm text-neutral-500">You can review and edit anytime before activation.</p>
          </div>
        </aside>
      </div>
    </PageShell>
  )
}

function JobDetailView({ jobId }: { jobId?: string }) {
  const [localJobs, setLocalJobs] = useState<AcpJob[]>([])
  const [remoteJob, setRemoteJob] = useState<AcpJob | null>(null)
  const [buybackBurn, setBuybackBurn] = useState<AcpBuybackBurn | null>(null)
  const [jobEvents, setJobEvents] = useState<AcpJobEvent[]>([])
  const [jobEvaluations, setJobEvaluations] = useState<AcpJobEvaluation[]>([])
  const [jobSettlements, setJobSettlements] = useState<AcpSettlement[]>([])
  const [feePolicy, setFeePolicy] = useState<AcpFeePolicy | null>(null)
  const [isLoading, setLoading] = useState(false)
  const [actionMessage, setActionMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const { accessToken, walletAddresses } = useAuth()
  const { signTransaction } = useTransactionSigner()
  useEffect(() => setLocalJobs(readLocalJobs()), [])

  useEffect(() => {
    if (!jobId) return
    let cancelled = false
    setLoading(true)
    getRemoteJob(jobId)
      .then((item) => {
        if (!cancelled) {
          setRemoteJob(item)
          setActionError(null)
          getJobBuybackBurn(item.id)
            .then((receipt) => {
              if (!cancelled) setBuybackBurn(receipt)
            })
            .catch(() => {
              if (!cancelled) setBuybackBurn(null)
            })
          getFeePolicy()
            .then((policy) => {
              if (!cancelled) setFeePolicy(policy)
            })
            .catch(() => {
              if (!cancelled) setFeePolicy(null)
            })
          if (accessToken) {
            Promise.all([
              listJobEvents(accessToken, item.id).catch(() => []),
              listJobEvaluations(accessToken, item.id).catch(() => []),
              listJobSettlements(accessToken, item.id).catch(() => []),
            ]).then(([events, evaluations, settlements]) => {
              if (!cancelled) {
                setJobEvents(events)
                setJobEvaluations(evaluations)
                setJobSettlements(settlements)
              }
            })
          } else {
            setJobEvents([])
            setJobEvaluations([])
            setJobSettlements([])
          }
        }
      })
      .catch((error) => {
        if (!cancelled) setActionError(errorMessage(error))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [accessToken, jobId])

  const job = remoteJob || localJobs.find((item) => item.id === jobId) || null
  const hasBuybackBurn = Boolean(buybackBurn)
  const pollingBuybackStatus = buybackBurn?.status

  useEffect(() => {
    if (!job?.id) return
    if (pollingBuybackStatus === 'COMPLETED' || pollingBuybackStatus === 'FAILED') return
    if (!hasBuybackBurn && !['RELEASED', 'COMPLETED'].includes(job.status)) return
    const timer = window.setInterval(() => {
      getJobBuybackBurn(job.id)
        .then(setBuybackBurn)
        .catch(() => undefined)
    }, 10000)
    return () => window.clearInterval(timer)
  }, [hasBuybackBurn, job?.id, job?.status, pollingBuybackStatus])

  const runJobAction = async (label: string, action: () => Promise<AcpJob>) => {
    setActionMessage(label)
    setActionError(null)
    try {
      const updated = await action()
      setRemoteJob(updated)
      saveLocalJob(updated)
      getJobBuybackBurn(updated.id)
        .then(setBuybackBurn)
        .catch(() => setBuybackBurn(null))
      getFeePolicy()
        .then(setFeePolicy)
        .catch(() => setFeePolicy(null))
      if (accessToken) {
        Promise.all([
          listJobEvents(accessToken, updated.id).catch(() => []),
          listJobEvaluations(accessToken, updated.id).catch(() => []),
          listJobSettlements(accessToken, updated.id).catch(() => []),
        ]).then(([events, evaluations, settlements]) => {
          setJobEvents(events)
          setJobEvaluations(evaluations)
          setJobSettlements(settlements)
        })
      }
    } catch (error) {
      setActionError(errorMessage(error))
    } finally {
      setActionMessage(null)
    }
  }

  const signAndSendJobTransaction = async (rawTransaction?: string) => {
    if (!rawTransaction) throw new Error('Wallet backend did not return a settlement transaction')
    const signed = await signTransaction(rawTransaction)
    return sendSignedTransaction(signed)
  }

  const approveAndRelease = async () => {
    if (!job) {
      setActionError('Job is not loaded')
      return
    }
    if (!accessToken) {
      setActionError('Login is required to approve and release ACP jobs')
      return
    }
    await runJobAction('Approving result', async () => {
      const approved = job.status === 'APPROVED'
        ? job
        : await evaluateAcpJob(accessToken, job.id, {
            decision: 'APPROVED',
            score: 100,
            evaluatorWallet: walletAddresses.solanaAddress || job.buyerWallet,
          })
      setActionMessage('Preparing release transaction')
      const releasePrepared = await releaseAcpJob(accessToken, approved.id, {
        evaluatorWallet: walletAddresses.solanaAddress || job.buyerWallet,
      })
      const txHash = await signAndSendJobTransaction(releasePrepared.escrow?.release?.transaction)
      return releaseAcpJob(accessToken, approved.id, {
        txHash,
        evaluatorWallet: walletAddresses.solanaAddress || job.buyerWallet,
      })
    })
  }

  const requestRefund = async () => {
    if (!job) {
      setActionError('Job is not loaded')
      return
    }
    if (!accessToken) {
      setActionError('Login is required to request a refund')
      return
    }
    const canRefundDirectly = ['REJECTED', 'EXPIRED', 'DISPUTED'].includes(job.status)
    await runJobAction(
      canRefundDirectly
        ? 'Preparing refund transaction'
        : 'Rejecting result and preparing refund',
      async () => {
        const rejected = canRefundDirectly
          ? job
          : await evaluateAcpJob(accessToken, job.id, {
              decision: 'REJECTED',
              reason: 'Rejected from Agent Commerce UI',
              evaluatorWallet: walletAddresses.solanaAddress || job.buyerWallet,
            })
        const refundPrepared = await refundAcpJob(accessToken, rejected.id, {
          evaluatorWallet: walletAddresses.solanaAddress || job.buyerWallet,
        })
        const txHash = await signAndSendJobTransaction(refundPrepared.escrow?.refund?.transaction)
        return refundAcpJob(accessToken, rejected.id, {
          txHash,
          evaluatorWallet: walletAddresses.solanaAddress || job.buyerWallet,
        })
      },
    )
  }

  if (!job) {
    return (
      <PageShell title="Job Result Detail" subtitle="Load a job from the ACP API or local job history.">
        <Panel>
          {isLoading ? (
            <p className="flex items-center gap-2 text-sm text-neutral-300">
              <Loader2 className="h-4 w-4 animate-spin text-violet-300" />
              Loading job from ACP API
            </p>
          ) : (
            <p className="text-sm text-amber-100">{actionError || 'Job not found'}</p>
          )}
        </Panel>
      </PageShell>
    )
  }

  const escrowAccount = job.escrowAccount || job.escrow?.createJob?.jobEscrowPda || '-'
  const deadlineLabel = job.deadlineUnix ? new Date(job.deadlineUnix * 1000).toLocaleString() : '-'
  const canApproveOrRelease = ['SUBMITTED', 'EVALUATING', 'APPROVED'].includes(job.status)
  const canRequestRefund = ['SUBMITTED', 'EVALUATING', 'REJECTED', 'EXPIRED', 'DISPUTED'].includes(job.status)
  const isFinalized = ['RELEASED', 'COMPLETED', 'REFUNDED'].includes(job.status)
  const completedTraceCount = job.trace.filter((item) => item.status === 'COMPLETED').length
  const traceProgress = job.trace.length > 0 ? `${completedTraceCount}/${job.trace.length} complete` : 'No timeline'
  const providerBps = feePolicy?.providerBps ?? job.quote?.feePolicy?.providerBps ?? 0
  const platformBps = feePolicy?.platformBps ?? job.quote?.feePolicy?.platformBps ?? 0
  const buybackBps = feePolicy?.burnOrBuybackBps ?? job.quote?.feePolicy?.burnOrBuybackBps ?? 0
  const evaluatorBps = feePolicy?.evaluatorBps ?? job.quote?.feePolicy?.evaluatorBps ?? 0
  const buybackBurnStatusText = buybackBurn ? buybackStatusLabel[buybackBurn.status] || buybackBurn.status : '-'
  const buybackBurnAmount = typeof buybackBurn?.amountUsdc === 'number' ? `${buybackBurn.amountUsdc} USDC` : '-'
  const buybackBurnMeta = buybackBurn
    ? `${buybackBurnStatusText} · ${buybackBurnAmount === '-' ? 'amount pending' : buybackBurnAmount}`
    : 'No receipt yet'
  const actionTitle = isFinalized
    ? 'Result finalized'
    : canApproveOrRelease
      ? 'Review deliverable'
      : canRequestRefund
        ? 'Refund review available'
        : 'Waiting for next step'
  const actionDescription = isFinalized
    ? 'Settlement is already complete. Use the receipts below only when you need audit details.'
    : canApproveOrRelease
      ? 'Approve the output, release settlement, or request refund review from here.'
      : canRequestRefund
        ? 'Request a refund review from here; audit and ledger details stay collapsed below.'
      : 'The job is not in a buyer review state yet.'

  return (
    <PageShell title="Job Result Detail" subtitle="Review execution trace, output deliverable, approval status, and USDC escrow receipt.">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-4">
          <Panel>
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-4">
                <img src={job.tokenImage} alt="" className="h-16 w-16 rounded-lg object-cover" />
                <div>
                  <h2 className="text-2xl font-semibold">{job.title}</h2>
                  <p className="mt-1 text-sm text-neutral-400">{job.providerName} · {job.tokenSymbol}</p>
                </div>
              </div>
              <StatusPill status={job.status} />
            </div>
          </Panel>
          <Panel>
            <h3 className="text-lg font-semibold">Deliverable</h3>
            <JobDeliverableView job={job} />
          </Panel>
        </div>
        <div className="flex flex-col gap-4">
          <Panel className="lg:sticky lg:top-4 lg:z-10">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-300">Next action</p>
                <h3 className="mt-1 text-lg font-semibold">{actionTitle}</h3>
                <p className="mt-2 text-sm leading-6 text-neutral-400">{actionDescription}</p>
              </div>
              <StatusPill status={job.status} />
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <DetailPill label="Paid" value={money(job.payoutUsdc)} />
              <DetailPill label="Run" value={job.runId ? shortAddress(job.runId) : '-'} />
              <DetailPill label="Trace" value={traceProgress} />
            </div>

            {(isLoading || actionMessage || actionError) && (
              <div className="mt-4 rounded-lg border border-white/10 bg-black/30 p-3">
                {(isLoading || actionMessage) && (
                  <p className="flex items-center gap-2 text-sm text-neutral-300">
                    <Loader2 className="h-4 w-4 animate-spin text-violet-300" />
                    {actionMessage || 'Loading job from ACP API'}
                  </p>
                )}
                {actionError && <p className="text-sm text-amber-100">{actionError}</p>}
              </div>
            )}

            <div className="mt-4 grid gap-2">
              <button
                onClick={approveAndRelease}
                disabled={Boolean(actionMessage) || !canApproveOrRelease}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-gradient-button px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                {job.status === 'APPROVED' ? 'Release Settlement' : 'Approve Result'}
              </button>
              <button
                onClick={requestRefund}
                disabled={Boolean(actionMessage) || !canRequestRefund}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-white/10 px-4 text-sm font-semibold text-white hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCcw className="h-4 w-4" />
                Request Refund Review
              </button>
            </div>
          </Panel>

          <Panel>
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-semibold">Receipt</h3>
              <span className="rounded-full border border-amber-300/20 bg-amber-400/10 px-2.5 py-1 text-xs font-semibold text-amber-100">{money(job.payoutUsdc)}</span>
            </div>
            <div className="mt-4 space-y-3">
              <InfoRow label="Updated">{job.updatedAt}</InfoRow>
              <InfoRow label="Deadline">{deadlineLabel}</InfoRow>
              <InfoRow label="Job ID">{shortAddress(job.id)}</InfoRow>
              <InfoRow label="Run ID">{job.runId ? shortAddress(job.runId) : '-'}</InfoRow>
              <InfoRow label="Escrow">{shortAddress(escrowAccount)}</InfoRow>
            </div>
          </Panel>

          <Panel>
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-semibold">Execution Timeline</h3>
              <span className="text-xs font-semibold text-neutral-500">{traceProgress}</span>
            </div>
            <TraceList trace={job.trace} />
          </Panel>

          <CompactDisclosure title="Fee Policy" meta={`Provider ${providerBps} bps · Platform ${platformBps} bps`}>
            <InfoRow label="Source">{feePolicy?.source || job.quote?.feePolicy?.source || '-'}</InfoRow>
            <InfoRow label="Version">{feePolicy?.version ?? job.quote?.feePolicy?.version ?? '-'}</InfoRow>
            <InfoRow label="Provider">{providerBps} bps</InfoRow>
            <InfoRow label="Platform">{platformBps} bps</InfoRow>
            <InfoRow label="Buyback">{buybackBps} bps</InfoRow>
            <InfoRow label="Evaluator">{evaluatorBps} bps</InfoRow>
          </CompactDisclosure>

          <CompactDisclosure title="Audit Trail" meta={`${jobEvents.length} lifecycle events`}>
            <div className="space-y-3">
              {jobEvents.length > 0 ? (
                jobEvents.map((event) => (
                  <div key={event.id} className="rounded-lg border border-white/10 bg-black/20 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-semibold text-white">{event.eventType}</span>
                      <span className="text-xs text-neutral-500">{event.nextStatus || event.previousStatus || '-'}</span>
                    </div>
                    <div className="mt-2 grid gap-1 text-xs text-neutral-400">
                      <span>{event.createdAt ? new Date(event.createdAt).toLocaleString() : '-'}</span>
                      <span>Actor {event.actorWallet ? shortAddress(event.actorWallet) : event.actorUserId || '-'}</span>
                      {event.txHash && <span>Tx <TxHashLink txHash={event.txHash} /></span>}
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-neutral-500">{accessToken ? 'No lifecycle events recorded yet.' : 'Login required to view lifecycle events.'}</p>
              )}
            </div>
          </CompactDisclosure>

          <CompactDisclosure title="Evaluator Decisions" meta={jobEvaluations.length > 0 ? `${jobEvaluations.length} recorded` : 'Approval history'}>
            <div className="space-y-3">
              {jobEvaluations.length > 0 ? (
                jobEvaluations.map((evaluation) => (
                  <div key={evaluation.id} className="rounded-lg border border-white/10 bg-black/20 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-semibold text-white">{evaluation.decision}</span>
                      <span className="text-xs text-neutral-500">{evaluation.score ?? '-'}</span>
                    </div>
                    <div className="mt-2 grid gap-1 text-xs text-neutral-400">
                      <span>{evaluation.createdAt ? new Date(evaluation.createdAt).toLocaleString() : '-'}</span>
                      <span>Evaluator {shortAddress(evaluation.evaluatorWallet)}</span>
                      {evaluation.submitTxHash && <span>Submit tx <TxHashLink txHash={evaluation.submitTxHash} /></span>}
                      {evaluation.reason && <span className="text-amber-100">{evaluation.reason}</span>}
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-neutral-500">{accessToken ? 'No evaluator decision recorded yet.' : 'Login required to view evaluator decisions.'}</p>
              )}
            </div>
          </CompactDisclosure>

          <CompactDisclosure title="Settlement Ledger" meta={jobSettlements.length > 0 ? `${jobSettlements.length} entries` : 'Settlement receipts'}>
            <div className="space-y-3">
              {jobSettlements.length > 0 ? (
                jobSettlements.map((settlement) => (
                  <div key={settlement.id} className="rounded-lg border border-white/10 bg-black/20 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-semibold text-white">{settlement.settlementType}</span>
                      <span className="text-xs text-neutral-500">{settlement.status}</span>
                    </div>
                    <div className="mt-2 grid gap-1 text-xs text-neutral-400">
                      <span>Total {formatUsdc(settlement.totalUsdc)} USDC</span>
                      <span>Provider {formatUsdc(settlement.providerAmountUsdc)} · Platform {formatUsdc(settlement.platformAmountUsdc)}</span>
                      <span>Buyback {formatUsdc(settlement.buybackAmountUsdc)} · Evaluator {formatUsdc(settlement.evaluatorAmountUsdc)}</span>
                      {settlement.txHash && <span>Tx <TxHashLink txHash={settlement.txHash} /></span>}
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-neutral-500">{accessToken ? 'No settlement ledger entry recorded yet.' : 'Login required to view settlement ledger.'}</p>
              )}
            </div>
          </CompactDisclosure>

          <CompactDisclosure title="Buyback / Burn" meta={buybackBurnMeta}>
            {buybackBurn ? (
              <>
                <InfoRow label="Status">{buybackBurnStatusText}</InfoRow>
                <InfoRow label="Amount">{buybackBurnAmount}</InfoRow>
                <InfoRow label="Token">{buybackBurn.linkedTokenSymbol || '-'}</InfoRow>
                <InfoRow label="Swap tx"><TxHashLink txHash={buybackBurn.swapTxHash} /></InfoRow>
                <InfoRow label="Burn tx"><TxHashLink txHash={buybackBurn.burnTxHash} /></InfoRow>
                {buybackBurn.status === 'PROCESSING' && <p className="text-neutral-400">Automatic buyback is running.</p>}
                {buybackBurn.errorMessage && <p className="text-amber-100">{buybackBurn.errorMessage}</p>}
              </>
            ) : (
              <p className="text-neutral-500">No buyback/burn receipt is available yet.</p>
            )}
          </CompactDisclosure>
        </div>
      </div>
    </PageShell>
  )
}

function TransactionDetailView({ txHash }: { txHash?: string }) {
  const [receipt, setReceipt] = useState<AcpTransactionDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!txHash) {
      setLoading(false)
      setError('Transaction hash is required.')
      return
    }

    let mounted = true
    setLoading(true)
    setError(null)
    getTransactionDetail(txHash)
      .then((value) => {
        if (!mounted) return
        setReceipt(value)
      })
      .catch((err) => {
        if (!mounted) return
        setError(errorMessage(err))
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })

    return () => {
      mounted = false
    }
  }, [txHash])

  const statusTone = receipt?.found
    ? receipt.successful
      ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-100'
      : 'border-red-400/30 bg-red-400/10 text-red-100'
    : 'border-amber-400/30 bg-amber-400/10 text-amber-100'
  const tokenChanges = receipt?.tokenBalanceChanges || []
  const solChanges = receipt?.solBalanceChanges || []
  const instructions = receipt?.instructions || []
  const accountKeys = receipt?.accountKeys || []

  return (
    <PageShell
      title="Transaction Detail"
      subtitle="Inspect Solana devnet receipt data for ACP escrow, settlement, buyback, and burn transactions."
      action={
        receipt ? (
          <>
            {receipt.explorerUrl ? (
              <a
                href={receipt.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-11 items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-4 text-sm font-semibold text-white hover:bg-white/10"
              >
                <ExternalLink className="h-4 w-4" />
                Solana Explorer
              </a>
            ) : null}
            <a
              href={solscanHref(receipt.txHash)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-11 items-center gap-2 rounded-lg border border-violet-300/30 bg-violet-500/10 px-4 text-sm font-semibold text-violet-100 hover:bg-violet-500/20"
            >
              <ExternalLink className="h-4 w-4" />
              Solscan
            </a>
          </>
        ) : null
      }
    >
      {loading ? (
        <Panel>
          <div className="flex items-center gap-3 text-neutral-300">
            <Loader2 className="h-5 w-5 animate-spin text-violet-300" />
            Loading transaction receipt
          </div>
        </Panel>
      ) : error ? (
        <Panel>
          <div className="flex items-start gap-3 text-amber-100">
            <X className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <h2 className="text-lg font-semibold">Unable to load transaction</h2>
              <p className="mt-2 text-sm text-neutral-400">{error}</p>
            </div>
          </div>
        </Panel>
      ) : receipt ? (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-5">
            <Panel>
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-violet-200">
                    <ReceiptText className="h-5 w-5" />
                    <span className="text-sm font-semibold">Signature</span>
                  </div>
                  <p className="mt-3 break-all font-mono text-sm text-white">{receipt.txHash}</p>
                </div>
                <span className={`w-fit rounded-full border px-3 py-1 text-xs font-semibold ${statusTone}`}>
                  {receipt.found ? (receipt.successful ? 'Success' : 'Failed') : 'Not found'}
                </span>
              </div>
              {receipt.message && <p className="mt-4 text-sm text-amber-100">{receipt.message}</p>}
            </Panel>

            <CompactDisclosure title="Token Balance Changes" meta={`${tokenChanges.length} accounts`} defaultOpen>
              {tokenChanges.length > 0 ? (
                <div className="space-y-3">
                  {tokenChanges.map((change) => (
                    <div key={`${change.accountIndex}-${change.mint}`} className="rounded-lg border border-white/10 bg-black/20 p-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-semibold text-white">{shortAddress(change.mint)}</span>
                        <span className={`font-semibold ${change.uiDelta < 0 ? 'text-red-200' : 'text-emerald-200'}`}>
                          {formatTokenDelta(change)}
                        </span>
                      </div>
                      <div className="mt-2 grid gap-1 text-xs text-neutral-400">
                        <span>Account index {change.accountIndex}</span>
                        <span>Owner {shortAddress(change.owner)}</span>
                        <span>Raw {change.preAmount} → {change.postAmount}</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-neutral-500">No SPL token balance changes were reported by the RPC.</p>
              )}
            </CompactDisclosure>

            <CompactDisclosure title="Instructions" meta={`${instructions.length} instructions`} defaultOpen>
              {instructions.length > 0 ? (
                <div className="space-y-3">
                  {instructions.map((instruction) => (
                    <div key={`${instruction.index}-${instruction.programId}`} className="rounded-lg border border-white/10 bg-black/20 p-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-semibold text-white">#{instruction.index + 1} {instruction.type || instruction.program || 'Instruction'}</span>
                        <span className="text-xs text-neutral-500">{shortAddress(instruction.programId)}</span>
                      </div>
                      {instruction.parsed ? <RawJsonBlock value={instruction.parsed} className="mt-3 max-h-56" /> : null}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-neutral-500">No parsed instructions are available for this transaction.</p>
              )}
            </CompactDisclosure>

            <CompactDisclosure title="Raw Receipt" meta="RPC payload">
              <RawJsonBlock value={receipt} />
            </CompactDisclosure>
          </div>

          <div className="space-y-5">
            <Panel>
              <h2 className="text-lg font-semibold">Receipt</h2>
              <div className="mt-4 space-y-3">
                <InfoRow label="Network">{receipt.network}</InfoRow>
                <InfoRow label="Status">{receipt.confirmationStatus || '-'}</InfoRow>
                <InfoRow label="Slot">{receipt.slot ?? '-'}</InfoRow>
                <InfoRow label="Block time">{formatBlockTime(receipt.blockTime)}</InfoRow>
                <InfoRow label="Fee">{receipt.fee === null || receipt.fee === undefined ? '-' : formatLamports(receipt.fee)}</InfoRow>
                <InfoRow label="Confirmations">{receipt.confirmations ?? '-'}</InfoRow>
              </div>
            </Panel>

            <Panel>
              <h2 className="text-lg font-semibold">Signers</h2>
              <div className="mt-4 space-y-2">
                {receipt.signers?.length ? (
                  receipt.signers.map((signer) => (
                    <p key={signer} className="break-all rounded-lg border border-white/10 bg-black/20 p-3 font-mono text-xs text-neutral-300">
                      {signer}
                    </p>
                  ))
                ) : (
                  <p className="text-sm text-neutral-500">No signer metadata returned.</p>
                )}
              </div>
            </Panel>

            <CompactDisclosure title="SOL Balance Changes" meta={`${solChanges.length} accounts`}>
              {solChanges.length > 0 ? (
                <div className="space-y-3">
                  {solChanges.map((change) => (
                    <div key={`${change.accountIndex}-${change.pubkey}`} className="rounded-lg border border-white/10 bg-black/20 p-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-white">{shortAddress(change.pubkey)}</span>
                        <span className={`font-semibold ${change.deltaLamports < 0 ? 'text-red-200' : 'text-emerald-200'}`}>
                          {formatLamports(change.deltaLamports)}
                        </span>
                      </div>
                      <p className="mt-2 text-xs text-neutral-500">Account index {change.accountIndex}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-neutral-500">No SOL balance changes were reported.</p>
              )}
            </CompactDisclosure>

            <CompactDisclosure title="Accounts" meta={`${accountKeys.length} keys`}>
              <div className="space-y-2">
                {accountKeys.map((key, index) => (
                  <div key={`${index}-${key.pubkey}`} className="rounded-lg border border-white/10 bg-black/20 p-3 text-xs">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-mono text-neutral-300">{shortAddress(key.pubkey)}</span>
                      <span className="text-neutral-500">#{index}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-neutral-500">
                      {key.signer && <span className="rounded-full bg-white/10 px-2 py-1">signer</span>}
                      {key.writable && <span className="rounded-full bg-white/10 px-2 py-1">writable</span>}
                      {key.source && <span className="rounded-full bg-white/10 px-2 py-1">{key.source}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </CompactDisclosure>
          </div>
        </div>
      ) : null}
    </PageShell>
  )
}

export default function AgentCommerceTemplate({ view, offeringId, jobId, txHash }: AgentCommerceTemplateProps) {
  if (view === 'wallet') return <WalletView />
  if (view === 'console') return <ConsoleView />
  if (view === 'create') return <CreateView />
  if (view === 'offering') return <OfferingRunView offeringId={offeringId} />
  if (view === 'job') return <JobDetailView jobId={jobId} />
  if (view === 'transaction') return <TransactionDetailView txHash={txHash} />
  if (view === 'my-jobs') return <MyJobsView />
  return <HomeView />
}
