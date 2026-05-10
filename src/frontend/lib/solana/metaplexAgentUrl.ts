export function getMetaplexAgentUrl(agentNftMintAddress: string) {
  const network = process.env.NEXT_PUBLIC_TOKEN_TRADING_NETWORK

  if (network === 'devnet' || network === 'testnet') {
    return `https://core.metaplex.com/explorer/${agentNftMintAddress}?env=${network}`
  }

  return `https://www.metaplex.com/agents/${agentNftMintAddress}`
}
