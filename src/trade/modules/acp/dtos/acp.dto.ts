import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export type AcpAgentTokenBindingStatus =
  | 'TOKEN_UNLINKED'
  | 'PENDING_LINK'
  | 'LINKED'
  | 'SUPERSEDED';

export type AcpOfferingStatus = 'DRAFT' | 'PUBLIC' | 'PAUSED';

export type AcpProviderProfileStatus =
  | 'DISCOVERED'
  | 'ACTIVATED'
  | 'SUSPENDED';

export type AcpJobStatus =
  | 'PENDING'
  | 'FUNDED'
  | 'RUNNING'
  | 'SUBMITTED'
  | 'EVALUATING'
  | 'APPROVED'
  | 'RELEASED'
  | 'REJECTED'
  | 'REFUNDED'
  | 'EXPIRED'
  | 'DISPUTED';

export class CreateAcpAgentDto {
  @ApiProperty({ description: 'Agent display name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: 'URL-safe slug' })
  @IsString()
  @IsNotEmpty()
  slug: string;

  @ApiPropertyOptional({ description: 'Agent bio / system context summary' })
  @IsOptional()
  @IsString()
  bio?: string;

  @ApiPropertyOptional({ description: 'Agent image URL' })
  @IsOptional()
  @IsString()
  imageUrl?: string;

  @ApiPropertyOptional({ description: 'Service tags' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  services?: string[];

  @ApiPropertyOptional({ description: 'Creator wallet used for registry docs' })
  @IsOptional()
  @IsString()
  creatorWallet?: string;

  @ApiPropertyOptional({
    description: 'Set false only for local UI work when devnet signer is absent',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  createOnChain?: boolean;
}

export class LinkAcpTokenDto {
  @ApiProperty({ description: 'Existing SPL mint created through Meteora DBC' })
  @IsString()
  @IsNotEmpty()
  tokenMint: string;

  @ApiPropertyOptional({ description: 'DBC pool address; inferred from DB if omitted' })
  @IsOptional()
  @IsString()
  dbcPoolAddress?: string;

  @ApiPropertyOptional({ description: 'Migrated DAMM pool address' })
  @IsOptional()
  @IsString()
  dammPoolAddress?: string;

  @ApiProperty({ description: 'Wallet signing the link intent' })
  @IsString()
  @IsNotEmpty()
  requesterWallet: string;
}

export class ConfirmAcpTokenLinkDto {
  @ApiProperty({ description: 'acp_agent_token_binding public id returned by link-token' })
  @IsString()
  @IsNotEmpty()
  bindingId: string;

  @ApiProperty({ description: 'Confirmed devnet transaction hash for the link intent' })
  @IsString()
  @IsNotEmpty()
  txHash: string;
}

export class ActivateAcpProviderProfileDto {
  @ApiPropertyOptional({ description: 'DBC token mint created by this user' })
  @IsOptional()
  @IsString()
  tokenMint?: string;

  @ApiPropertyOptional({
    description: 'Metaplex Agent/Core asset already minted during DBC creation',
  })
  @IsOptional()
  @IsString()
  metaplexAgentAsset?: string;

  @ApiPropertyOptional({
    description: 'Connected owner wallet, used to confirm creator wallet when provided',
  })
  @IsOptional()
  @IsString()
  ownerWallet?: string;
}

export class CreateAcpOfferingDto {
  @ApiPropertyOptional({
    description: 'Activated trade-owned ACP provider profile id',
  })
  @IsOptional()
  @IsString()
  providerProfileId?: string;

  @ApiPropertyOptional({
    description: 'Legacy provider ACP agent id; kept for old standalone-agent paths',
  })
  @IsOptional()
  @IsString()
  agentId?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  shortTitle?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiProperty({ description: 'USDC service fee before split' })
  @IsNumber()
  @Min(0.01)
  priceUsdc: number;

  @ApiPropertyOptional({ description: 'Category label used by FE' })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({ description: 'Offering tags' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ description: 'Estimated runtime in seconds' })
  @IsOptional()
  @IsNumber()
  @Min(1)
  runtimeSeconds?: number;

  @ApiPropertyOptional({ description: 'Handler version id from idolly-agent' })
  @IsOptional()
  @IsString()
  handlerVersionId?: string;

  @ApiPropertyOptional({ description: 'Packaged handler artifact URI from idolly-agent' })
  @IsOptional()
  @IsString()
  handlerArtifactUri?: string;

  @ApiPropertyOptional({ description: 'Packaged handler artifact hash from idolly-agent' })
  @IsOptional()
  @IsString()
  handlerArtifactHash?: string;

  @ApiPropertyOptional({ description: 'Input schema shown by FE' })
  @IsOptional()
  @IsObject()
  inputSchema?: Record<string, any>;

  @ApiPropertyOptional({ description: 'Preview deliverable' })
  @IsOptional()
  @IsObject()
  outputPreview?: Record<string, any>;

  @ApiPropertyOptional({ enum: ['DRAFT', 'PUBLIC', 'PAUSED'] })
  @IsOptional()
  @IsIn(['DRAFT', 'PUBLIC', 'PAUSED'])
  status?: AcpOfferingStatus;
}

export class UpdateAcpOfferingDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsNumber()
  @Min(0.01)
  priceUsdc?: number;

  @IsOptional()
  @IsIn(['DRAFT', 'PUBLIC', 'PAUSED'])
  status?: AcpOfferingStatus;
}

export class QuoteAcpJobDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  offeringId: string;
}

export class CreateAcpJobDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  offeringId: string;

  @ApiProperty({ description: 'Buyer wallet that will fund USDC escrow' })
  @IsString()
  @IsNotEmpty()
  buyerWallet: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  input?: Record<string, any>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  idempotencyKey?: string;
}

export class FundAcpJobDto {
  @ApiPropertyOptional({ enum: ['CREATE_ESCROW', 'FUND_ESCROW'] })
  @IsOptional()
  @IsIn(['CREATE_ESCROW', 'FUND_ESCROW'])
  stage?: 'CREATE_ESCROW' | 'FUND_ESCROW';

  @ApiPropertyOptional({ description: 'Signed devnet funding tx hash' })
  @IsOptional()
  @IsString()
  txHash?: string;

  @ApiPropertyOptional({ description: 'Confirmed create_job tx hash' })
  @IsOptional()
  @IsString()
  createTxHash?: string;

  @ApiPropertyOptional({ description: 'Confirmed fund_job tx hash' })
  @IsOptional()
  @IsString()
  fundingTxHash?: string;

  @ApiPropertyOptional({ description: 'Buyer wallet for tx generation' })
  @IsOptional()
  @IsString()
  buyerWallet?: string;
}

export class RunAcpJobDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  executionGrant?: string;

  @ApiPropertyOptional({ description: 'Confirmed submit_result transaction hash' })
  @IsOptional()
  @IsString()
  submitTxHash?: string;

  @ApiPropertyOptional({ description: 'Wallet signing submit_result; defaults to buyer/evaluator wallet' })
  @IsOptional()
  @IsString()
  submitterWallet?: string;
}

export class EvaluateAcpJobDto {
  @ApiProperty({ enum: ['APPROVED', 'REJECTED'] })
  @IsIn(['APPROVED', 'REJECTED'])
  decision: 'APPROVED' | 'REJECTED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  score?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  evaluatorWallet?: string;
}

export class ReleaseAcpJobDto {
  @ApiPropertyOptional({ description: 'Confirmed approve/release tx hash' })
  @IsOptional()
  @IsString()
  txHash?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  evaluatorWallet?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  providerWallet?: string;
}

export class RefundAcpJobDto {
  @ApiPropertyOptional({ description: 'Confirmed reject/refund tx hash' })
  @IsOptional()
  @IsString()
  txHash?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  evaluatorWallet?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  buyerWallet?: string;
}

export class RecordAcpBuybackSwapDto {
  @ApiProperty({ description: 'Confirmed swap transaction hash' })
  @IsString()
  @IsNotEmpty()
  txHash: string;

  @ApiProperty({ description: 'Raw linked-token amount received from the buyback swap' })
  @IsString()
  @IsNotEmpty()
  burnAmountRaw: string;
}

export class RecordAcpBuybackBurnDto {
  @ApiProperty({ description: 'Confirmed SPL burn transaction hash' })
  @IsString()
  @IsNotEmpty()
  txHash: string;
}
