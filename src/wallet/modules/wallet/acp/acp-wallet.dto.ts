import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
} from "class-validator";

export class AcpCreateAgentDto {
  @IsNotEmpty()
  @IsString()
  name: string;

  @IsNotEmpty()
  @IsString()
  slug: string;

  @IsOptional()
  @IsString()
  bio?: string;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  services?: string[];

  @IsOptional()
  @IsString()
  creatorWallet?: string;

  @IsOptional()
  @IsString()
  collectionAddress?: string;
}

export class AcpCreateAgentResponseDto {
  agentAsset: string;
  agentIdentityPda: string;
  agentWalletPda: string;
  collectionAddress: string;
  registrationUri: string;
  nftMetadataUri: string;
  registryStatus: "REGISTERED" | "PENDING";
  tokenBindingStatus: "TOKEN_UNLINKED";
  network: "devnet";
  cost: {
    total: string;
    txCount: number;
  };
}

export class AcpLinkTokenTrDto {
  @IsNotEmpty()
  @IsString()
  agentAsset: string;

  @IsOptional()
  @IsString()
  agentIdentityPda?: string;

  @IsOptional()
  @IsString()
  agentWalletPda?: string;

  @IsNotEmpty()
  @IsString()
  tokenMint: string;

  @IsOptional()
  @IsString()
  tokenSymbol?: string;

  @IsNotEmpty()
  @IsString()
  dbcPoolAddress: string;

  @IsOptional()
  @IsString()
  dammPoolAddress?: string;

  @IsNotEmpty()
  @IsString()
  creatorWallet: string;

  @IsNotEmpty()
  @IsString()
  requesterWallet: string;

  @IsOptional()
  @IsString()
  idempotencyKey?: string;
}

export class AcpLinkTokenTrResponseDto {
  success: boolean;
  bindingMode: "METAPLEX_SET_AGENT_TOKEN" | "IDOLLY_AGENT_TOKEN_BINDING";
  metaplexSetAgentTokenAvailable: boolean;
  requiresProgramDeploy: boolean;
  agentTokenBindingPda?: string;
  transaction?: string;
  transactionDescription: string;
  verification: {
    tokenMintExists: boolean;
    dbcPoolMatchesToken: boolean;
    requesterMatchesCreatorWallet: boolean;
  };
  message?: string;
}

export class AcpEscrowInitializeConfigTrDto {
  @IsNotEmpty()
  @IsString()
  authorityWallet: string;

  @IsOptional()
  @IsString()
  platformTreasuryWallet?: string;

  @IsOptional()
  @IsString()
  buybackVaultWallet?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10000)
  providerBps?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10000)
  platformBps?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10000)
  burnOrBuybackBps?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10000)
  evaluatorBps?: number;
}

export class AcpEscrowUpdateFeePolicyTrDto {
  @IsNotEmpty()
  @IsString()
  authorityWallet: string;

  @IsNumber()
  @Min(0)
  @Max(10000)
  providerBps: number;

  @IsNumber()
  @Min(0)
  @Max(10000)
  platformBps: number;

  @IsNumber()
  @Min(0)
  @Max(10000)
  burnOrBuybackBps: number;

  @IsNumber()
  @Min(0)
  @Max(10000)
  evaluatorBps: number;
}

export class AcpEscrowSetPauseTrDto {
  @IsNotEmpty()
  @IsString()
  authorityWallet: string;

  @IsBoolean()
  paused: boolean;
}

export class AcpEscrowCreateJobTrDto {
  @IsNotEmpty()
  @IsString()
  jobId: string;

  @IsNotEmpty()
  @IsString()
  buyerWallet: string;

  @IsNotEmpty()
  @IsString()
  providerWallet: string;

  @IsNotEmpty()
  @IsString()
  evaluatorWallet: string;

  @IsNotEmpty()
  @IsString()
  agentAsset: string;

  @IsOptional()
  @IsString()
  agentTokenBindingPda?: string;

  @IsNotEmpty()
  @IsString()
  linkedTokenMint: string;

  @IsNotEmpty()
  @IsNumber()
  @Min(0.01)
  amountUsdc: number;

  @IsOptional()
  @IsInt()
  deadlineUnix?: number;

  @IsOptional()
  @IsString()
  artifactHash?: string;
}

export class AcpEscrowActionTrDto {
  @IsNotEmpty()
  @IsString()
  jobId: string;

  @IsNotEmpty()
  @IsString()
  walletAddress: string;

  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsString()
  buyerWallet?: string;
}

export class AcpEscrowSubmitResultTrDto extends AcpEscrowActionTrDto {
  @IsNotEmpty()
  @IsString()
  deliverableHash: string;
}

export class AcpEscrowReleaseTrDto extends AcpEscrowActionTrDto {
  @IsOptional()
  @IsString()
  providerWallet?: string;

  @IsOptional()
  @IsString()
  evaluatorWallet?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10000)
  providerBps?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10000)
  platformBps?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10000)
  burnOrBuybackBps?: number;
}

export class AcpEscrowTrResponseDto {
  success: boolean;
  requiresProgramDeploy: boolean;
  programId?: string;
  jobEscrowPda?: string;
  configPda?: string;
  vaultAta?: string;
  transaction?: string;
  transactionDescription: string;
  message?: string;
  accounts?: Record<string, string>;
}

export type AcpEscrowAction =
  | "CREATE_JOB"
  | "FUND_JOB"
  | "SUBMIT_RESULT"
  | "APPROVE_JOB"
  | "REJECT_JOB"
  | "CANCEL_EXPIRED_JOB"
  | "UPDATE_FEE_POLICY"
  | "SET_PAUSE";

export class AcpUsdcBalanceDto {
  @IsNotEmpty()
  @IsString()
  walletAddress: string;
}

export class AcpBurnTokenTrDto {
  @IsNotEmpty()
  @IsString()
  ownerWallet: string;

  @IsNotEmpty()
  @IsString()
  tokenMint: string;

  @IsOptional()
  @IsString()
  amountRaw?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  amountUi?: number;
}

export class AcpBurnTokenTrResponseDto {
  success: boolean;
  tokenMint: string;
  ownerWallet: string;
  ownerTokenAta: string;
  amountRaw: string;
  decimals: number;
  transaction: string;
  transactionDescription: string;
  network: "devnet";
}

export class AcpExecuteBuybackBurnDto {
  @IsOptional()
  @IsString()
  executorWallet?: string;

  @IsNotEmpty()
  @IsString()
  tokenMint: string;

  @IsNotEmpty()
  @IsString()
  poolAddress: string;

  @IsOptional()
  @IsString()
  configAddress?: string;

  @IsNumber()
  @Min(0.000001)
  amountSol: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(5000)
  slippageBps?: number;

  @IsOptional()
  @IsString()
  dammPoolAddress?: string;
}

export class AcpExecuteBuybackBurnResponseDto {
  success: boolean;
  executorWallet: string;
  tokenMint: string;
  ownerTokenAta: string;
  amountSol: number;
  slippageBps: number;
  swapTxHashes: string[];
  burnTxHash: string;
  burnAmountRaw: string;
  tokenBalanceBeforeRaw: string;
  tokenBalanceAfterBuyRaw: string;
  tokenBalanceAfterBurnRaw: string;
  smartBuy: any;
  burn: AcpBurnTokenTrResponseDto;
  network: "devnet";
}

export class AcpUsdcBalanceResponseDto {
  walletAddress: string;
  usdcMint: string;
  ata: string;
  balance: string;
  decimals: number;
  network: "devnet";
}

export class AcpAgentIdentityResponseDto {
  agentAsset: string;
  agentIdentityPda: string;
  agentWalletPda: string;
  registered: boolean;
  registryStatus: "REGISTERED" | "PENDING";
  network: "devnet";
}

export class AcpTokenBindingLookupResponseDto {
  tokenMint: string;
  agentAsset?: string;
  programId?: string;
  requiresProgramDeploy: boolean;
  requiresAgentAsset: boolean;
  agentTokenBindingPda?: string;
  tokenMintExists: boolean;
  accountExists: boolean;
  owner?: string;
  lamports?: number;
  dataLength?: number;
  network: "devnet";
  message?: string;
}

export class AcpEscrowJobLookupResponseDto {
  jobId: string;
  programId?: string;
  requiresProgramDeploy: boolean;
  jobEscrowPda: string;
  vaultAta?: string;
  accountExists: boolean;
  status?: "CREATED" | "FUNDED" | "SUBMITTED" | "RELEASED" | "REFUNDED" | "EXPIRED" | "UNKNOWN";
  amountUsdcRaw?: string;
  deadlineUnix?: number;
  owner?: string;
  lamports?: number;
  dataLength?: number;
  network: "devnet";
  message?: string;
}

export class AcpTxReceiptResponseDto {
  txHash: string;
  found: boolean;
  successful: boolean;
  slot?: number;
  confirmationStatus?: string | null;
  confirmations?: number | null;
  err?: unknown;
  blockTime?: number | null;
  fee?: number | null;
  network: "devnet";
  explorerUrl?: string;
  signers?: string[];
  accountKeys?: Array<{
    pubkey: string;
    signer: boolean;
    writable: boolean;
    source?: string;
  }>;
  instructions?: Array<{
    index: number;
    program?: string;
    programId: string;
    parsed?: unknown;
    type?: string;
  }>;
  tokenBalanceChanges?: Array<{
    accountIndex: number;
    mint: string;
    owner?: string;
    programId?: string;
    preAmount: string;
    postAmount: string;
    deltaAmount: string;
    decimals: number;
    uiDelta: number;
  }>;
  solBalanceChanges?: Array<{
    accountIndex: number;
    pubkey: string;
    preLamports: number;
    postLamports: number;
    deltaLamports: number;
  }>;
  message?: string;
}
