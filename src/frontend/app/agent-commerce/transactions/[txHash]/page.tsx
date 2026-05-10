import AgentCommerceTemplate from '@/components/templates/AgentCommerceTemplate'

export default function AgentCommerceTransactionPage({
  params,
}: {
  params: { txHash: string }
}) {
  return <AgentCommerceTemplate view="transaction" txHash={decodeURIComponent(params.txHash)} />
}
