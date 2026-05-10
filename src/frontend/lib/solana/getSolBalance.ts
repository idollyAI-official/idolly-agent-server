const LAMPORTS_PER_SOL = 1_000_000_000
const MIN_GAS_SOL = 0.005

export async function getSolBalance(walletAddress: string): Promise<string | null> {
  if (!walletAddress) return null

  try {
    const response = await fetch('/api/solana-rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: `balance-${Date.now()}`,
        method: 'getBalance',
        params: [walletAddress, { commitment: 'confirmed' }],
      }),
    })

    if (!response.ok) return null

    const json = await response.json()
    const lamports = json?.result?.value
    if (typeof lamports !== 'number') return null

    return (lamports / LAMPORTS_PER_SOL).toFixed(6)
  } catch {
    return null
  }
}

export function hasSufficientSolBalance(solBalance: string): boolean {
  return Number(solBalance) >= MIN_GAS_SOL
}
