import {
  BadRequestException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Keypair } from '@solana/web3.js';
import {
  AcpAgentProfileEntity,
  AcpAgentTokenBindingStatus,
} from '@src/common/db/entities/acp.agent-profile.entity';
import { AcpAgentTokenBindingEntity } from '@src/common/db/entities/acp.agent-token-binding.entity';
import {
  AcpJobEntity,
  AcpJobStatus,
} from '@src/common/db/entities/acp.job.entity';
import { AcpJobEventEntity } from '@src/common/db/entities/acp.job-event.entity';
import {
  AcpFeePolicyEntity,
  AcpFeePolicyStatus,
} from '@src/common/db/entities/acp.fee-policy.entity';
import {
  AcpEvaluationDecision,
  AcpEvaluationEntity,
} from '@src/common/db/entities/acp.evaluation.entity';
import {
  AcpSettlementEntity,
  AcpSettlementStatus,
  AcpSettlementType,
} from '@src/common/db/entities/acp.settlement.entity';
import {
  AcpHandlerVersionEntity,
  AcpHandlerVersionStatus,
} from '@src/common/db/entities/acp.handler-version.entity';
import {
  AcpAgentExecutionDelegationEntity,
  AcpExecutionDelegationStatus,
} from '@src/common/db/entities/acp.agent-execution-delegation.entity';
import { AcpAgentRegistryReceiptEntity } from '@src/common/db/entities/acp.agent-registry-receipt.entity';
import {
  AcpBuybackBurnEntity,
  AcpBuybackBurnStatus,
} from '@src/common/db/entities/acp.buyback-burn.entity';
import { AcpChainReceiptEntity } from '@src/common/db/entities/acp.chain-receipt.entity';
import {
  AcpOfferingEntity,
  AcpOfferingStatus,
} from '@src/common/db/entities/acp.offering.entity';
import {
  AcpProviderProfileEntity,
  AcpProviderProfileStatus,
} from '@src/common/db/entities/acp.provider-profile.entity';
import { AcpReputationEventEntity } from '@src/common/db/entities/acp.reputation-event.entity';
import { AcpReputationSnapshotEntity } from '@src/common/db/entities/acp.reputation-snapshot.entity';
import { DammPoolEntity } from '@src/common/db/entities/dbc.damm.pool.entity';
import { DbcPoolEntity } from '@src/common/db/entities/dbc.pool.entity';
import { UserEntity } from '@src/common/db/entities/user.entity';
import {
  XConnectionEntity,
  XConnectionStatus,
} from '@src/common/db/entities/x.connect.entity';
import { WalletService } from '@src/modules/wallet/services/wallet.service';
import { createHash, createHmac, randomUUID } from 'crypto';
import { In, LessThanOrEqual, Not, Repository } from 'typeorm';
import {
  ActivateAcpProviderProfileDto,
  CreateAcpAgentDto,
  CreateAcpJobDto,
  CreateAcpOfferingDto,
  ConfirmAcpTokenLinkDto,
  EvaluateAcpJobDto,
  FundAcpJobDto,
  LinkAcpTokenDto,
  QuoteAcpJobDto,
  RecordAcpBuybackBurnDto,
  RecordAcpBuybackSwapDto,
  RefundAcpJobDto,
  ReleaseAcpJobDto,
  RunAcpJobDto,
  UpdateAcpOfferingDto,
} from './dtos/acp.dto';
import { AcpAgentHttpClient } from './acp.agent.http.client';
import { InjectAcpRepository } from './acp.db';

export interface AcpJobQuote {
  offeringId: string;
  priceUsdc: number;
  totalUsdc: number;
  providerAmountUsdc: number;
  platformAmountUsdc: number;
  burnOrBuybackAmountUsdc: number;
  evaluatorAmountUsdc: number;
  feePolicy: {
    id: string | null;
    policyKey: string;
    version: number;
    source: 'db' | 'env';
    providerBps: number;
    platformBps: number;
    burnOrBuybackBps: number;
    evaluatorBps: number;
  };
  settlementAsset: 'USDC';
  network: 'solana-devnet';
}

interface EnsureTokenFirstAgentForPoolInput {
  pool: DbcPoolEntity;
  poolAddress: string;
  tokenMint: string;
  user: UserEntity;
  registryReceipt?: Record<string, any> | null;
}

interface ResolvedAcpFeePolicy {
  id: string | null;
  policyKey: string;
  version: number;
  source: 'db' | 'env';
  providerBps: number;
  platformBps: number;
  burnOrBuybackBps: number;
  evaluatorBps: number;
  network: 'solana-devnet';
  effectiveFrom: Date | null;
  effectiveUntil: Date | null;
}

interface ResolvedOfferingProvider {
  agent: AcpAgentProfileEntity;
  providerProfile: AcpProviderProfileEntity | null;
  providerName: string;
  providerAgentAsset: string;
  linkedTokenMint: string | null;
  linkedTokenSymbol: string | null;
}

@Injectable()
export class AcpService {
  private readonly logger = new Logger(AcpService.name);
  private readonly providerBps = Number(process.env.ACP_PROVIDER_BPS ?? 8000);
  private readonly platformBps = Number(process.env.ACP_PLATFORM_BPS ?? 1000);
  private readonly burnOrBuybackBps = Number(
    process.env.ACP_BUYBACK_BURN_BPS ?? 1000,
  );
  private readonly evaluatorBps = Number(process.env.ACP_EVALUATOR_BPS ?? 0);

  constructor(
    @Inject(forwardRef(() => WalletService))
    private readonly walletService: WalletService,
    private readonly acpAgentHttpClient: AcpAgentHttpClient,
    @InjectRepository(DbcPoolEntity)
    private readonly poolRepository: Repository<DbcPoolEntity>,
    @InjectRepository(XConnectionEntity)
    private readonly xConnectionRepository: Repository<XConnectionEntity>,
    @InjectAcpRepository(AcpAgentProfileEntity)
    private readonly agentRepository: Repository<AcpAgentProfileEntity>,
    @InjectAcpRepository(AcpProviderProfileEntity)
    private readonly providerProfileRepository: Repository<AcpProviderProfileEntity>,
    @InjectAcpRepository(AcpAgentTokenBindingEntity)
    private readonly bindingRepository: Repository<AcpAgentTokenBindingEntity>,
    @InjectAcpRepository(AcpOfferingEntity)
    private readonly offeringRepository: Repository<AcpOfferingEntity>,
    @InjectAcpRepository(AcpJobEntity)
    private readonly jobRepository: Repository<AcpJobEntity>,
    @InjectAcpRepository(AcpJobEventEntity)
    private readonly jobEventRepository: Repository<AcpJobEventEntity>,
    @InjectAcpRepository(AcpFeePolicyEntity)
    private readonly feePolicyRepository: Repository<AcpFeePolicyEntity>,
    @InjectAcpRepository(AcpEvaluationEntity)
    private readonly evaluationRepository: Repository<AcpEvaluationEntity>,
    @InjectAcpRepository(AcpSettlementEntity)
    private readonly settlementRepository: Repository<AcpSettlementEntity>,
    @InjectAcpRepository(AcpHandlerVersionEntity)
    private readonly handlerVersionRepository: Repository<AcpHandlerVersionEntity>,
    @InjectAcpRepository(AcpAgentExecutionDelegationEntity)
    private readonly executionDelegationRepository: Repository<AcpAgentExecutionDelegationEntity>,
    @InjectAcpRepository(AcpAgentRegistryReceiptEntity)
    private readonly registryReceiptRepository: Repository<AcpAgentRegistryReceiptEntity>,
    @InjectAcpRepository(AcpBuybackBurnEntity)
    private readonly buybackBurnRepository: Repository<AcpBuybackBurnEntity>,
    @InjectAcpRepository(AcpChainReceiptEntity)
    private readonly chainReceiptRepository: Repository<AcpChainReceiptEntity>,
    @InjectAcpRepository(AcpReputationEventEntity)
    private readonly reputationEventRepository: Repository<AcpReputationEventEntity>,
    @InjectAcpRepository(AcpReputationSnapshotEntity)
    private readonly reputationSnapshotRepository: Repository<AcpReputationSnapshotEntity>,
  ) {}

  async createAgent(dto: CreateAcpAgentDto, user: UserEntity) {
    const duplicate = await this.agentRepository.findOne({
      where: { ownerUserId: user.id, slug: dto.slug },
    });
    if (duplicate) {
      throw new BadRequestException(`Agent slug already exists: ${dto.slug}`);
    }

    const onChain =
      dto.createOnChain !== false && process.env.ACP_DEV_MOCK_CHAIN !== 'true'
        ? await this.walletService.createAcpAgent({
            name: dto.name,
            slug: dto.slug,
            bio: dto.bio,
            imageUrl: dto.imageUrl,
            services: dto.services,
            creatorWallet: dto.creatorWallet,
          })
        : this.mockAgentIdentity(dto.slug);

    const saved = await this.agentRepository.save({
      publicId: `acp_agent_${randomUUID()}`,
      ownerUserId: user.id,
      name: dto.name,
      slug: dto.slug,
      bio: dto.bio ?? null,
      imageUrl: dto.imageUrl ?? null,
      services: dto.services?.length ? dto.services : ['agent-commerce'],
      agentAsset: onChain.agentAsset,
      agentIdentityPda: onChain.agentIdentityPda,
      agentWalletPda: onChain.agentWalletPda,
      registryStatus: onChain.registryStatus,
      tokenBindingStatus: AcpAgentTokenBindingStatus.TOKEN_UNLINKED,
      registryReceipt: onChain,
    });

    await this.recordAgentRegistryReceipt(saved, onChain, 'standalone-create');
    return this.presentAgent(saved);
  }

  async listMyAgents(user: UserEntity) {
    const agents = await this.agentRepository.find({
      where: { ownerUserId: user.id },
      order: { createdAt: 'DESC' },
    });
    return Promise.all(agents.map((agent) => this.presentAgent(agent)));
  }

  async getAgent(id: string) {
    return this.presentAgent(await this.getAgentEntity(id));
  }

  async getTokenAgent(tokenMint: string) {
    const binding = await this.bindingRepository.findOne({
      where: { tokenMint, status: Not(AcpAgentTokenBindingStatus.SUPERSEDED) },
    });
    if (!binding) return null;
    const agent = await this.agentRepository.findOne({
      where: { publicId: binding.agentPublicId },
    });
    return agent ? this.presentAgent(agent) : null;
  }

  async getWalletUsdcBalance(walletAddress: string) {
    return this.walletService.getAcpUsdcBalance(walletAddress);
  }

  async getActiveFeePolicy() {
    return this.presentFeePolicy(await this.resolveActiveFeePolicy());
  }

  async listMyProviderProfiles(user: UserEntity) {
    const profiles = await this.providerProfileRepository.find({
      where: { ownerUserId: user.id },
      order: { createdAt: 'DESC' },
    });
    return profiles.map((profile) => this.presentProviderProfile(profile));
  }

  async getProviderProfile(id: string) {
    return this.presentProviderProfile(await this.getProviderProfileEntity(id));
  }

  async activateProviderProfile(
    dto: ActivateAcpProviderProfileDto,
    user: UserEntity,
  ) {
    if (!dto.tokenMint && !dto.metaplexAgentAsset) {
      throw new BadRequestException(
        'Activate Jobs requires a DBC token mint or Metaplex Agent asset',
      );
    }

    const pool = await this.findPoolForProviderActivation(dto);
    await this.assertCanBindPool(pool, user);
    if (
      dto.ownerWallet &&
      dto.ownerWallet.toLowerCase() !== pool.creatorAddress.toLowerCase()
    ) {
      throw new ForbiddenException(
        'Connected owner wallet does not match the DBC creator wallet',
      );
    }

    const metaplexAgentAsset = dto.metaplexAgentAsset || pool.nftAddress;
    if (
      dto.metaplexAgentAsset &&
      pool.nftAddress &&
      dto.metaplexAgentAsset !== pool.nftAddress
    ) {
      throw new BadRequestException(
        'Metaplex Agent asset does not match the DBC token registry record',
      );
    }
    if (!metaplexAgentAsset || !pool.agentWalletPda) {
      throw new BadRequestException(
        'DBC token is missing Metaplex Agent registry data; trade requires nftAddress and agentWalletPda from wallet before Agent Commerce activation',
      );
    }

    const existingAgent = await this.agentRepository.findOne({
      where: { agentAsset: metaplexAgentAsset },
    });
    const agentIdentityPda =
      existingAgent?.agentIdentityPda ||
      this.mockAgentIdentity(`provider:${pool.tokenMint}`).agentIdentityPda;
    const agent = await this.ensureTokenFirstAgentProfile({
      pool,
      user,
      agentAsset: metaplexAgentAsset,
      agentIdentityPda,
      agentWalletPda: existingAgent?.agentWalletPda || pool.agentWalletPda,
      registryReceipt: {
        agentAsset: metaplexAgentAsset,
        agentIdentityPda,
        agentWalletPda: existingAgent?.agentWalletPda || pool.agentWalletPda,
        registryStatus: pool.registryStatus || existingAgent?.registryStatus,
        registrationUri: pool.registrationUri || undefined,
        source: 'dbc-metaplex-agent-provider-profile',
      },
    });

    const existingProfile = await this.providerProfileRepository.findOne({
      where: [
        { metaplexAgentAsset },
        { linkedTokenMint: pool.tokenMint },
      ],
    });
    if (existingProfile && existingProfile.ownerUserId !== user.id) {
      throw new ForbiddenException(
        'Only the provider profile owner can activate this DBC token',
      );
    }
    if (
      existingProfile &&
      existingProfile.linkedTokenMint !== pool.tokenMint
    ) {
      throw new BadRequestException(
        'Metaplex Agent asset is already attached to a different provider token',
      );
    }
    if (
      existingProfile &&
      existingProfile.metaplexAgentAsset !== metaplexAgentAsset
    ) {
      throw new BadRequestException(
        'DBC token is already attached to a different provider Metaplex Agent',
      );
    }

    const payload = {
      ownerUserId: user.id,
      agentPublicId: agent.publicId,
      metaplexAgentAsset,
      metaplexAgentRegistryId:
        agent.agentIdentityPda || pool.registrationUri || null,
      linkedTokenMint: pool.tokenMint,
      tokenSymbol: pool.tokenSymbol,
      tokenName: pool.tokenName,
      tokenImage: pool.tokenImage || null,
      creatorWallet: pool.creatorAddress,
      status: AcpProviderProfileStatus.ACTIVATED,
      services: ['agent-commerce', 'meteora-dbc', 'metaplex-agent'],
      activatedAt: existingProfile?.activatedAt || new Date(),
    };

    const saved = await this.providerProfileRepository.save(
      existingProfile
        ? Object.assign(existingProfile, payload)
        : {
            publicId: `acp_provider_${randomUUID()}`,
            ...payload,
          },
    );

    return this.presentProviderProfile(saved);
  }

  async linkToken(agentId: string, dto: LinkAcpTokenDto, user: UserEntity) {
    const agent = await this.getOwnedAgentEntity(agentId, user);
    const activeAgentBinding = await this.bindingRepository.findOne({
      where: {
        agentPublicId: agent.publicId,
        status: Not(AcpAgentTokenBindingStatus.SUPERSEDED),
      },
    });
    if (activeAgentBinding) {
      throw new BadRequestException('Agent already has a linked utility token');
    }

    const pool = await this.findPoolForBinding(dto);
    await this.assertCanBindPool(pool, user);
    await this.assertTokenNotAlreadyLinked(pool.tokenMint);

    const dammPoolAddress =
      dto.dammPoolAddress || (pool.dammPool as DammPoolEntity)?.dammPoolAddress;
    const walletResponse = await this.walletService.createAcpAgentTokenLinkTr({
      agentAsset: agent.agentAsset,
      agentIdentityPda: agent.agentIdentityPda,
      agentWalletPda: agent.agentWalletPda,
      tokenMint: pool.tokenMint,
      tokenSymbol: pool.tokenSymbol,
      dbcPoolAddress: pool.poolAddress,
      dammPoolAddress,
      creatorWallet: pool.creatorAddress,
      requesterWallet: dto.requesterWallet,
      idempotencyKey: `link:${agent.publicId}:${pool.tokenMint}`,
    });
    this.assertWalletBindingVerification(walletResponse);

    const status = walletResponse.requiresProgramDeploy
      ? AcpAgentTokenBindingStatus.PENDING_LINK
      : AcpAgentTokenBindingStatus.PENDING_LINK;

    const binding = await this.bindingRepository.save({
      publicId: `acp_binding_${randomUUID()}`,
      agentPublicId: agent.publicId,
      agentAsset: agent.agentAsset,
      tokenMint: pool.tokenMint,
      tokenSymbol: pool.tokenSymbol,
      dbcPoolAddress: pool.poolAddress,
      dammPoolAddress: dammPoolAddress ?? null,
      creatorWallet: pool.creatorAddress,
      agentTokenBindingPda: walletResponse.agentTokenBindingPda ?? null,
      bindingMode: walletResponse.bindingMode,
      linkIntentTransaction: walletResponse.transaction ?? null,
      linkIntentTxHash: null,
      status,
      verification: walletResponse.verification,
    });

    await this.agentRepository.update(agent.id, { tokenBindingStatus: status });
    return this.presentBinding(binding);
  }

  async confirmLinkToken(
    agentId: string,
    dto: ConfirmAcpTokenLinkDto,
    user: UserEntity,
  ) {
    const agent = await this.getOwnedAgentEntity(agentId, user);
    const binding = await this.bindingRepository.findOne({
      where: { publicId: dto.bindingId, agentPublicId: agent.publicId },
    });
    if (!binding) {
      throw new NotFoundException(
        `ACP token binding not found: ${dto.bindingId}`,
      );
    }
    if (binding.status === AcpAgentTokenBindingStatus.SUPERSEDED) {
      throw new BadRequestException(
        'Superseded token bindings cannot be confirmed',
      );
    }
    this.assertCanonicalTokenBinding(binding);

    await this.assertConfirmedTxHash(dto.txHash, 'ACP token link', {
      subjectType: 'binding',
      subjectPublicId: binding.publicId,
      action: 'LINK_TOKEN',
    });
    await this.assertBindingAccountConfirmed(binding);
    binding.linkIntentTxHash = dto.txHash;
    binding.status = AcpAgentTokenBindingStatus.LINKED;
    const saved = await this.bindingRepository.save(binding);
    await this.agentRepository.update(agent.id, {
      tokenBindingStatus: AcpAgentTokenBindingStatus.LINKED,
    });

    return this.presentBinding(saved);
  }

  async refreshLinkToken(
    agentId: string,
    bindingId: string,
    user: UserEntity,
  ) {
    const agent = await this.getOwnedAgentEntity(agentId, user);
    const binding = await this.bindingRepository.findOne({
      where: { publicId: bindingId, agentPublicId: agent.publicId },
    });
    if (!binding) {
      throw new NotFoundException(
        `ACP token binding not found: ${bindingId}`,
      );
    }
    if (binding.status !== AcpAgentTokenBindingStatus.PENDING_LINK) {
      throw new BadRequestException(
        'Only pending ACP token bindings can refresh a link transaction',
      );
    }

    const walletResponse = await this.walletService.createAcpAgentTokenLinkTr({
      agentAsset: agent.agentAsset,
      agentIdentityPda: agent.agentIdentityPda,
      agentWalletPda: agent.agentWalletPda,
      tokenMint: binding.tokenMint,
      tokenSymbol: binding.tokenSymbol,
      dbcPoolAddress: binding.dbcPoolAddress,
      dammPoolAddress: binding.dammPoolAddress || undefined,
      creatorWallet: binding.creatorWallet,
      requesterWallet: binding.creatorWallet,
      idempotencyKey: `refresh:${binding.publicId}:${Date.now()}`,
    });
    this.assertWalletBindingVerification(walletResponse);

    if (!walletResponse.transaction) {
      throw new BadRequestException(
        'Wallet service did not return a refreshed token link transaction',
      );
    }
    if (
      binding.agentTokenBindingPda &&
      walletResponse.agentTokenBindingPda &&
      binding.agentTokenBindingPda !== walletResponse.agentTokenBindingPda
    ) {
      throw new BadRequestException(
        'Refreshed AgentTokenBinding PDA does not match the stored binding intent',
      );
    }

    binding.agentTokenBindingPda =
      walletResponse.agentTokenBindingPda ?? binding.agentTokenBindingPda;
    binding.bindingMode = walletResponse.bindingMode ?? binding.bindingMode;
    binding.linkIntentTransaction = walletResponse.transaction;
    binding.linkIntentTxHash = null;
    binding.verification = {
      ...(binding.verification || {}),
      ...(walletResponse.verification || {}),
    };
    const saved = await this.bindingRepository.save(binding);

    await this.agentRepository.update(agent.id, {
      tokenBindingStatus: AcpAgentTokenBindingStatus.PENDING_LINK,
    });
    return this.presentBinding(saved);
  }

  async ensureTokenFirstAgentForPool(input: EnsureTokenFirstAgentForPoolInput) {
    const existingBinding = await this.bindingRepository.findOne({
      where: {
        tokenMint: input.tokenMint,
        status: Not(AcpAgentTokenBindingStatus.SUPERSEDED),
      },
    });
    if (existingBinding) {
      const existingAgent = await this.agentRepository.findOne({
        where: { publicId: existingBinding.agentPublicId },
      });
      return {
        agent: existingAgent ? await this.presentAgent(existingAgent) : null,
        binding: this.presentBinding(existingBinding),
        created: false,
      };
    }

    const receipt = input.registryReceipt || {};
    const agentAsset =
      receipt.agentAsset || receipt.nftAddress || input.pool.nftAddress;
    const agentWalletPda =
      receipt.agentWalletPda ||
      receipt.agentWallet ||
      input.pool.agentWalletPda;
    const agentIdentityPda =
      receipt.agentIdentityPda ||
      receipt.agentIdentity ||
      this.mockAgentIdentity(`token-first:${input.tokenMint}`).agentIdentityPda;

    if (!agentAsset || !agentWalletPda) {
      throw new BadRequestException(
        'Agent registry receipt must include nftAddress and agentWalletPda before ACP token-first binding',
      );
    }

    const agent = await this.ensureTokenFirstAgentProfile({
      pool: input.pool,
      user: input.user,
      agentAsset,
      agentIdentityPda,
      agentWalletPda,
      registryReceipt: receipt,
    });

    const agentBinding = await this.bindingRepository.findOne({
      where: {
        agentPublicId: agent.publicId,
        status: Not(AcpAgentTokenBindingStatus.SUPERSEDED),
      },
    });
    if (agentBinding) {
      return {
        agent: await this.presentAgent(agent),
        binding: this.presentBinding(agentBinding),
        created: false,
      };
    }

    const dammPoolAddress =
      (input.pool.dammPool as DammPoolEntity)?.dammPoolAddress ?? null;
    const walletResponse = await this.walletService.createAcpAgentTokenLinkTr({
      agentAsset: agent.agentAsset,
      agentIdentityPda: agent.agentIdentityPda,
      agentWalletPda: agent.agentWalletPda,
      tokenMint: input.tokenMint,
      tokenSymbol: input.pool.tokenSymbol,
      dbcPoolAddress: input.poolAddress,
      dammPoolAddress,
      creatorWallet: input.pool.creatorAddress,
      requesterWallet: input.pool.creatorAddress,
      idempotencyKey: `token-first:${agent.publicId}:${input.tokenMint}`,
    });
    this.assertWalletBindingVerification(walletResponse);

    const binding = await this.bindingRepository.save({
      publicId: `acp_binding_${randomUUID()}`,
      agentPublicId: agent.publicId,
      agentAsset: agent.agentAsset,
      tokenMint: input.tokenMint,
      tokenSymbol: input.pool.tokenSymbol,
      dbcPoolAddress: input.poolAddress,
      dammPoolAddress,
      creatorWallet: input.pool.creatorAddress,
      agentTokenBindingPda: walletResponse.agentTokenBindingPda ?? null,
      bindingMode: walletResponse.bindingMode,
      linkIntentTransaction: walletResponse.transaction ?? null,
      linkIntentTxHash: null,
      status: AcpAgentTokenBindingStatus.PENDING_LINK,
      verification: {
        ...(walletResponse.verification || {}),
        sourcePoolLaunch: true,
      },
    });

    await this.agentRepository.update(agent.id, {
      tokenBindingStatus: AcpAgentTokenBindingStatus.PENDING_LINK,
    });

    return {
      agent: await this.presentAgent({
        ...agent,
        tokenBindingStatus: AcpAgentTokenBindingStatus.PENDING_LINK,
      } as AcpAgentProfileEntity),
      binding: this.presentBinding(binding),
      created: true,
    };
  }

  async listOfferings() {
    const offerings = await this.offeringRepository.find({
      where: { status: AcpOfferingStatus.PUBLIC },
      order: { createdAt: 'DESC' },
    });
    return offerings.map((offering) => this.presentOffering(offering));
  }

  async getOffering(id: string) {
    return this.presentOffering(await this.getOfferingEntity(id));
  }

  async createOffering(dto: CreateAcpOfferingDto, user: UserEntity) {
    const status =
      (dto.status as AcpOfferingStatus) || AcpOfferingStatus.PUBLIC;
    this.assertOfferingPricePolicy({
      title: dto.title,
      category: dto.category,
      tags: dto.tags,
      priceUsdc: dto.priceUsdc,
    });
    const provider = await this.resolveOfferingProvider(dto, user, status);
    if (status === AcpOfferingStatus.PUBLIC) {
      this.assertOfferingHandlerReady(status, {
        handlerVersionId: dto.handlerVersionId,
        handlerArtifactUri: dto.handlerArtifactUri,
        handlerArtifactHash: dto.handlerArtifactHash,
      });
    }

    const offering = await this.offeringRepository.save({
      publicId: `acp_offering_${randomUUID()}`,
      agentPublicId: provider.agent.publicId,
      providerProfileId: provider.providerProfile?.publicId ?? null,
      providerUserId: user.id,
      providerName: provider.providerName,
      providerAgentAsset: provider.providerAgentAsset,
      linkedTokenMint: provider.linkedTokenMint,
      linkedTokenSymbol: provider.linkedTokenSymbol,
      title: dto.title,
      shortTitle: dto.shortTitle || dto.title,
      description: dto.description,
      priceUsdc: dto.priceUsdc.toFixed(6),
      category: dto.category || 'agent',
      tags: dto.tags || [],
      runtimeSeconds: dto.runtimeSeconds || 120,
      handlerVersionId: dto.handlerVersionId ?? null,
      handlerArtifactUri: dto.handlerArtifactUri ?? null,
      handlerArtifactHash: dto.handlerArtifactHash ?? null,
      inputSchema:
        dto.inputSchema ||
        ({
          type: 'object',
          properties: { prompt: { type: 'string', title: 'Prompt' } },
        } as Record<string, any>),
      outputPreview: dto.outputPreview ?? null,
      status,
      evaluatorPolicy: 'BUYER',
    });

    await this.recordHandlerVersion(offering);
    return this.presentOffering(offering);
  }

  async updateOffering(
    id: string,
    dto: UpdateAcpOfferingDto,
    user: UserEntity,
  ) {
    const offering = await this.getOfferingEntity(id);
    if (offering.providerUserId !== user.id) {
      throw new ForbiddenException(
        'Only the provider can update this offering',
      );
    }

    const nextStatus = (dto.status as AcpOfferingStatus) ?? offering.status;
    const nextPriceUsdc =
      dto.priceUsdc !== undefined ? dto.priceUsdc : Number(offering.priceUsdc);
    this.assertOfferingPricePolicy({
      title: dto.title ?? offering.title,
      category: offering.category,
      tags: offering.tags || [],
      priceUsdc: nextPriceUsdc,
    });
    let nextBinding: AcpAgentTokenBindingEntity | null = null;
    if (nextStatus === AcpOfferingStatus.PUBLIC) {
      if (offering.providerProfileId) {
        const providerProfile = await this.getProviderProfileEntity(
          offering.providerProfileId,
        );
        if (providerProfile.status !== AcpProviderProfileStatus.ACTIVATED) {
          throw new BadRequestException(
            'Activate Agent Commerce before publishing job offerings',
          );
        }
      } else {
        nextBinding = await this.getLinkedBinding(offering.agentPublicId);
        if (!nextBinding) {
          throw new BadRequestException(
            'Confirm the Meteora DBC utility token link before publishing job offerings',
          );
        }
        if (
          offering.linkedTokenMint &&
          nextBinding.tokenMint !== offering.linkedTokenMint
        ) {
          throw new BadRequestException(
            'Confirm the Meteora DBC utility token link before publishing job offerings',
          );
        }
        this.assertCanonicalTokenBinding(nextBinding);
      }
      this.assertOfferingHandlerReady(nextStatus, offering);
    }

    await this.offeringRepository.update(offering.id, {
      title: dto.title ?? offering.title,
      description: dto.description ?? offering.description,
      priceUsdc:
        dto.priceUsdc !== undefined
          ? dto.priceUsdc.toFixed(6)
          : offering.priceUsdc,
      status: nextStatus,
      linkedTokenMint: nextBinding
        ? nextBinding.tokenMint
        : offering.linkedTokenMint,
      linkedTokenSymbol: nextBinding
        ? nextBinding.tokenSymbol
        : offering.linkedTokenSymbol,
    });

    return this.getOffering(id);
  }

  async quoteJob(dto: QuoteAcpJobDto): Promise<AcpJobQuote> {
    return this.quoteForOffering(await this.getOfferingEntity(dto.offeringId));
  }

  async createJob(dto: CreateAcpJobDto, user?: UserEntity) {
    const offering = await this.getOfferingEntity(dto.offeringId);
    if (offering.status !== AcpOfferingStatus.PUBLIC) {
      throw new BadRequestException('Only PUBLIC offerings can be run');
    }
    this.assertOfferingHandlerReady(offering.status, offering);
    let providerCreatorWallet: string | null = null;
    if (offering.providerProfileId) {
      const providerProfile = await this.getProviderProfileEntity(
        offering.providerProfileId,
      );
      providerCreatorWallet = providerProfile.creatorWallet;
      if (providerProfile.status !== AcpProviderProfileStatus.ACTIVATED) {
        throw new BadRequestException(
          'Offering provider must have activated Agent Commerce before jobs can run',
        );
      }
      if (providerProfile.linkedTokenMint !== offering.linkedTokenMint) {
        throw new BadRequestException(
          'Offering provider profile token does not match the offering token',
        );
      }
    } else {
      const binding = await this.getLinkedBinding(offering.agentPublicId);
      if (!binding || binding.tokenMint !== offering.linkedTokenMint) {
        throw new BadRequestException(
          'Offering provider must have a confirmed linked token before jobs can run',
        );
      }
      providerCreatorWallet = binding.creatorWallet;
      this.assertCanonicalTokenBinding(binding);
    }
    if (user?.id && offering.providerUserId === user.id) {
      throw new ForbiddenException(
        'Providers cannot run their own public job offerings',
      );
    }
    if (
      providerCreatorWallet &&
      dto.buyerWallet.toLowerCase() === providerCreatorWallet.toLowerCase()
    ) {
      throw new ForbiddenException(
        'Provider owner wallet cannot run its own public job offering',
      );
    }

    if (dto.idempotencyKey) {
      const existing = await this.jobRepository.findOne({
        where: {
          offeringPublicId: offering.publicId,
          buyerWallet: dto.buyerWallet,
          idempotencyKey: dto.idempotencyKey,
        },
      });
      if (existing) return this.presentJob(existing);
    }

    const quote = await this.quoteForOffering(offering);
    const job = await this.jobRepository.save({
      publicId: `acp_job_${randomUUID()}`,
      offeringPublicId: offering.publicId,
      buyerUserId: user?.id ?? null,
      buyerWallet: dto.buyerWallet,
      idempotencyKey: dto.idempotencyKey ?? null,
      providerUserId: offering.providerUserId,
      providerProfileId: offering.providerProfileId,
      providerAgentAsset: offering.providerAgentAsset,
      linkedTokenMint: offering.linkedTokenMint,
      linkedTokenSymbol: offering.linkedTokenSymbol,
      deadlineUnix: null,
      input: dto.input || {},
      status: AcpJobStatus.PENDING,
      quote,
      escrow: null,
      run: null,
      evaluation: null,
    });
    await this.recordJobEvent({
      jobPublicId: job.publicId,
      eventType: 'JOB_CREATED',
      actorUserId: user?.id ?? null,
      actorWallet: dto.buyerWallet,
      nextStatus: job.status,
      metadata: {
        offeringId: offering.publicId,
        providerAgentAsset: job.providerAgentAsset,
        linkedTokenMint: job.linkedTokenMint,
        quote,
      },
    });

    return this.presentJob(job);
  }

  async fundJob(id: string, dto: FundAcpJobDto, user?: UserEntity) {
    const job = await this.getJobEntity(id);
    this.assertJobBuyer(job, user);
    const previousStatus = job.status;
    const offering = await this.getOfferingEntity(job.offeringPublicId);
    const providerProfile = offering.providerProfileId
      ? await this.getProviderProfileEntity(offering.providerProfileId)
      : null;
    const agent = providerProfile
      ? await this.getProviderProfileAgent(providerProfile)
      : await this.getAgentEntity(offering.agentPublicId);
    const binding = await this.getLinkedBinding(agent.publicId);
    if (providerProfile) {
      if (providerProfile.status !== AcpProviderProfileStatus.ACTIVATED) {
        throw new BadRequestException(
          'Job provider profile is not active; escrow cannot be created',
        );
      }
      if (providerProfile.linkedTokenMint !== job.linkedTokenMint) {
        throw new BadRequestException(
          'Job provider profile token does not match the job token',
        );
      }
    } else {
      if (!binding || binding.tokenMint !== job.linkedTokenMint) {
        throw new BadRequestException(
          'Job provider token binding is not confirmed; escrow cannot be created',
        );
      }
      this.assertCanonicalTokenBinding(binding);
    }
    const buyerWallet = dto.buyerWallet || job.buyerWallet;
    const stage =
      dto.stage ||
      (dto.fundingTxHash || job.escrow?.createTxHash
        ? 'FUND_ESCROW'
        : 'CREATE_ESCROW');

    if (stage === 'FUND_ESCROW') {
      await this.assertConfirmedTxHash(
        dto.createTxHash || job.escrow?.createTxHash || dto.txHash,
        'ACP escrow create',
        {
          subjectType: 'job',
          subjectPublicId: job.publicId,
          action: 'CREATE_ESCROW',
        },
      );
      if (dto.createTxHash || job.escrow?.createTxHash || dto.txHash) {
        await this.assertEscrowJobStatus(job.publicId, ['CREATED', 'FUNDED']);
      }
      await this.assertConfirmedTxHash(
        dto.fundingTxHash || dto.txHash,
        'ACP escrow fund',
        {
          subjectType: 'job',
          subjectPublicId: job.publicId,
          action: 'FUND_ESCROW',
        },
      );
      if (dto.fundingTxHash || dto.txHash) {
        await this.assertEscrowJobStatus(job.publicId, ['FUNDED']);
      }
      const tx = await this.walletService.createAcpEscrowFundJobTr({
        jobId: job.publicId,
        walletAddress: buyerWallet,
        buyerWallet,
      });
      job.escrow = {
        ...(job.escrow || {}),
        createTxHash:
          dto.createTxHash || job.escrow?.createTxHash || dto.txHash,
        fund: tx,
        fundingTxHash: dto.fundingTxHash || dto.txHash,
        requestedByUserId: user?.id,
      };
      job.status =
        dto.fundingTxHash || dto.txHash
          ? AcpJobStatus.FUNDED
          : AcpJobStatus.PENDING;
      const saved = await this.jobRepository.save(job);
      await this.recordJobEvent({
        jobPublicId: saved.publicId,
        eventType:
          saved.status === AcpJobStatus.FUNDED
            ? 'ESCROW_FUNDED'
            : 'ESCROW_FUND_PREPARED',
        actorUserId: user?.id ?? null,
        actorWallet: buyerWallet,
        previousStatus,
        nextStatus: saved.status,
        txHash: dto.fundingTxHash || dto.txHash || null,
        metadata: {
          stage,
          createTxHash: saved.escrow?.createTxHash,
          fundingTxHash: saved.escrow?.fundingTxHash,
        },
      });
      return this.presentJob(saved);
    }

    await this.assertConfirmedTxHash(
      dto.createTxHash || dto.txHash,
      'ACP escrow create',
      {
        subjectType: 'job',
        subjectPublicId: job.publicId,
        action: 'CREATE_ESCROW',
      },
    );
    const tx = await this.walletService.createAcpEscrowCreateJobTr({
      jobId: job.publicId,
      buyerWallet,
      providerWallet: agent.agentWalletPda,
      evaluatorWallet: buyerWallet,
      agentAsset: job.providerAgentAsset,
      agentTokenBindingPda: binding?.agentTokenBindingPda ?? undefined,
      linkedTokenMint: job.linkedTokenMint,
      amountUsdc: Number(job.quote.totalUsdc),
      artifactHash: this.hashJson(job.input),
    });
    const deadlineUnix = Number(tx.accounts?.deadlineUnix || 0) || null;

    job.escrow = {
      ...(job.escrow || {}),
      createJob: tx,
      createTxHash: dto.createTxHash || dto.txHash,
      deadlineUnix,
      requestedByUserId: user?.id,
    };
    job.deadlineUnix = deadlineUnix;
    job.status = AcpJobStatus.PENDING;
    const saved = await this.jobRepository.save(job);
    await this.recordJobEvent({
      jobPublicId: saved.publicId,
      eventType: 'ESCROW_CREATE_PREPARED',
      actorUserId: user?.id ?? null,
      actorWallet: buyerWallet,
      previousStatus,
      nextStatus: saved.status,
      txHash: dto.createTxHash || dto.txHash || null,
      metadata: {
        stage,
        createTxHash: saved.escrow?.createTxHash,
        escrowJobPda: tx.jobEscrowPda,
      },
    });
    return this.presentJob(saved);
  }

  async runJob(id: string, dto: RunAcpJobDto, user?: UserEntity) {
    const job = await this.getJobEntity(id);
    this.assertJobParticipant(job, user);
    const previousStatus = job.status;
    if (
      [AcpJobStatus.SUBMITTED, AcpJobStatus.DISPUTED].includes(job.status) &&
      dto.submitTxHash
    ) {
      await this.assertConfirmedTxHash(
        dto.submitTxHash,
        'ACP escrow submit result',
        {
          subjectType: 'job',
          subjectPublicId: job.publicId,
          action: 'SUBMIT_RESULT',
        },
      );
      await this.assertEscrowJobStatus(job.publicId, ['SUBMITTED']);
      job.run = {
        ...(job.run || {}),
        submitTxHash: dto.submitTxHash,
        submitterWallet: dto.submitterWallet || job.buyerWallet,
      };
      let saved = await this.jobRepository.save(job);
      await this.recordJobEvent({
        jobPublicId: saved.publicId,
        eventType: 'RESULT_SUBMIT_CONFIRMED',
        actorUserId: user?.id ?? null,
        actorWallet: dto.submitterWallet || job.buyerWallet,
        previousStatus,
        nextStatus: saved.status,
        txHash: dto.submitTxHash,
        metadata: {
          runId: saved.run?.runId,
          deliverableHash: saved.run?.deliverableHash,
        },
      });
      if (this.shouldAutoApproveSuccessfulResult(saved)) {
        saved = await this.autoApproveSuccessfulResult(saved, user, {
          evaluatorWallet: dto.submitterWallet || job.buyerWallet,
        });
      }
      return this.presentJob(saved);
    }
    if (job.status !== AcpJobStatus.FUNDED) {
      throw new BadRequestException('Job must be FUNDED before run');
    }

    const offering = await this.getOfferingEntity(job.offeringPublicId);
    const agent = await this.getAgentEntity(offering.agentPublicId);
    const faceReferenceUrl = await this.resolveAcpRunFaceReferenceUrl(
      job,
      offering,
      agent,
    );
    this.assertOfferingHandlerReady(offering.status, offering);
    const submittedAt = new Date().toISOString();
    const runId = `run_${randomUUID()}`;
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const priceSnapshotHash = this.hashJson(job.quote);
    const artifactHash =
      offering.handlerArtifactHash || `mock:${offering.publicId}:${runId}`;
    const executionGrant = this.createExecutionGrantToken({
      jobId: job.publicId,
      runId,
      offeringId: offering.publicId,
      providerAgentAsset: job.providerAgentAsset,
      linkedTokenMint: job.linkedTokenMint,
      artifactHash,
      priceSnapshotHash,
      expiresAt,
    });

    if (process.env.ACP_AGENT_RUN_MOCK !== 'true') {
      const agentRun = await this.acpAgentHttpClient.runHandler({
        jobId: job.publicId,
        runId,
        offeringId: offering.publicId,
        handlerVersionId: offering.handlerVersionId,
        artifactUri: offering.handlerArtifactUri,
        artifactHash: offering.handlerArtifactHash,
        input: job.input || {},
        runtimeSeconds: offering.runtimeSeconds || 120,
        context: {
          sellerUserId: String(job.providerUserId),
          sellerAgentId: offering.agentPublicId,
          providerAgentName: agent.name,
          providerAgentImageUrl: agent.imageUrl,
          idolProfileUrl: faceReferenceUrl,
          faceReferenceUrl,
          frontIdolId: agent.slug,
          traceId: `trace_${job.publicId}`,
          providerAgentAsset: job.providerAgentAsset,
          linkedTokenMint: job.linkedTokenMint,
          linkedTokenSymbol: job.linkedTokenSymbol,
          offeringTitle: offering.title,
          offeringDescription: offering.description,
          offeringCategory: offering.category,
          offeringTags: offering.tags || [],
          escrowAccount: job.escrow?.jobEscrowPda,
          settlementAsset: 'USDC',
        },
        executionGrant: {
          token: executionGrant,
          expiresAt,
          priceSnapshotHash,
        },
      });

      const deliverableHash =
        agentRun?.deliverable?.hash ||
        this.hashJson({
          deliverable: agentRun?.deliverable,
          returnValue: agentRun?.returnValue,
          finishedAt: agentRun?.finishedAt,
        });
      const submitResult =
        await this.walletService.createAcpEscrowSubmitResultTr({
          jobId: job.publicId,
          walletAddress: dto.submitterWallet || job.buyerWallet,
          deliverableHash,
        });

      job.status =
        agentRun?.status === 'SUBMITTED'
          ? AcpJobStatus.SUBMITTED
          : AcpJobStatus.DISPUTED;
      job.run = {
        executionGrant,
        submittedAt,
        runner: 'idolly-agent',
        runId,
        deliverableHash,
        submitResult,
        response: agentRun,
      };

      const saved = await this.jobRepository.save(job);
      await this.recordJobEvent({
        jobPublicId: saved.publicId,
        eventType:
          saved.status === AcpJobStatus.SUBMITTED
            ? 'JOB_RUN_SUBMITTED'
            : 'JOB_RUN_DISPUTED',
        actorUserId: user?.id ?? null,
        actorWallet: dto.submitterWallet || job.buyerWallet,
        previousStatus,
        nextStatus: saved.status,
        metadata: {
          runId,
          runner: 'idolly-agent',
          deliverableHash,
          handlerVersionId: offering.handlerVersionId,
        },
      });
      await this.recordExecutionDelegation({
        job: saved,
        offering,
        runId,
        executionGrant,
        artifactHash,
        priceSnapshotHash,
        expiresAt,
        status: AcpExecutionDelegationStatus.USED,
      });
      await this.recordReputationEventForJob(saved, {
        eventType: 'JOB_SUBMITTED',
        scoreDelta: 1,
        weight: 1,
        evidenceHash: deliverableHash,
        actorWallet: dto.submitterWallet || job.buyerWallet,
        metadata: { runId, handlerVersionId: offering.handlerVersionId },
      });
      return this.presentJob(saved);
    }

    const deliverableHash = this.hashJson({
      jobId: job.publicId,
      input: job.input,
      submittedAt,
    });
    const submitResult = await this.walletService.createAcpEscrowSubmitResultTr(
      {
        jobId: job.publicId,
        walletAddress: dto.submitterWallet || job.buyerWallet,
        deliverableHash,
      },
    );
    job.status = AcpJobStatus.SUBMITTED;
    job.run = {
      executionGrant,
      deliverableHash,
      submitResult,
      submittedAt,
      runner: 'idolly-agent',
      runId,
      mock: true,
    };

    const saved = await this.jobRepository.save(job);
    await this.recordJobEvent({
      jobPublicId: saved.publicId,
      eventType: 'JOB_RUN_SUBMITTED',
      actorUserId: user?.id ?? null,
      actorWallet: dto.submitterWallet || job.buyerWallet,
      previousStatus,
      nextStatus: saved.status,
      metadata: {
        runId,
        runner: 'idolly-agent',
        deliverableHash,
        mock: true,
      },
    });
    await this.recordExecutionDelegation({
      job: saved,
      offering,
      runId,
      executionGrant,
      artifactHash,
      priceSnapshotHash,
      expiresAt,
      status: AcpExecutionDelegationStatus.USED,
      metadata: { mock: true },
    });
    await this.recordReputationEventForJob(saved, {
      eventType: 'JOB_SUBMITTED',
      scoreDelta: 1,
      weight: 1,
      evidenceHash: deliverableHash,
      actorWallet: dto.submitterWallet || job.buyerWallet,
      metadata: { runId, mock: true },
    });
    return this.presentJob(saved);
  }

  async evaluateJob(id: string, dto: EvaluateAcpJobDto, user?: UserEntity) {
    const job = await this.getJobEntity(id);
    this.assertJobEvaluator(job, user);
    const previousStatus = job.status;
    if (
      ![AcpJobStatus.SUBMITTED, AcpJobStatus.EVALUATING].includes(job.status)
    ) {
      throw new BadRequestException('Job must be SUBMITTED before evaluation');
    }

    job.status =
      dto.decision === 'APPROVED'
        ? AcpJobStatus.APPROVED
        : AcpJobStatus.REJECTED;
    job.evaluation = {
      decision: dto.decision,
      reason: dto.reason,
      score: dto.score,
      evaluatorWallet: dto.evaluatorWallet,
      evaluatedAt: new Date().toISOString(),
    };

    const saved = await this.jobRepository.save(job);
    await this.recordJobEvent({
      jobPublicId: saved.publicId,
      eventType:
        saved.status === AcpJobStatus.APPROVED
          ? 'JOB_APPROVED'
          : 'JOB_REJECTED',
      actorUserId: user?.id ?? null,
      actorWallet: dto.evaluatorWallet,
      previousStatus,
      nextStatus: saved.status,
      metadata: saved.evaluation || {},
    });
    await this.recordEvaluation(saved, dto, user);
    await this.recordReputationEventForJob(saved, {
      eventType:
        dto.decision === 'APPROVED'
          ? 'EVALUATION_APPROVED'
          : 'EVALUATION_REJECTED',
      scoreDelta: dto.decision === 'APPROVED' ? 8 : -6,
      weight: dto.score ? Math.max(0.25, dto.score / 100) : 1,
      evidenceHash: saved.run?.deliverableHash ?? null,
      actorWallet: dto.evaluatorWallet || job.buyerWallet,
      metadata: saved.evaluation || {},
    });
    return this.presentJob(saved);
  }

  private shouldAutoApproveSuccessfulResult(job: AcpJobEntity) {
    if (job.status !== AcpJobStatus.SUBMITTED || job.evaluation) return false;
    const response = job.run?.response;
    return response?.status === 'SUBMITTED' && !response?.error;
  }

  private async autoApproveSuccessfulResult(
    job: AcpJobEntity,
    user: UserEntity | undefined,
    options: { evaluatorWallet?: string | null },
  ) {
    const previousStatus = job.status;
    const evaluatorWallet = options.evaluatorWallet || job.buyerWallet;
    const evaluation: EvaluateAcpJobDto = {
      decision: 'APPROVED',
      score: 100,
      reason: 'Auto-approved after successful handler response and confirmed result submission.',
      evaluatorWallet,
    };
    job.status = AcpJobStatus.APPROVED;
    job.evaluation = {
      decision: evaluation.decision,
      reason: evaluation.reason,
      score: evaluation.score,
      evaluatorWallet,
      evaluatedAt: new Date().toISOString(),
    };

    const saved = await this.jobRepository.save(job);
    await this.recordJobEvent({
      jobPublicId: saved.publicId,
      eventType: 'JOB_APPROVED',
      actorUserId: user?.id ?? null,
      actorWallet: evaluatorWallet,
      previousStatus,
      nextStatus: saved.status,
      metadata: saved.evaluation || {},
    });
    await this.recordEvaluation(saved, evaluation, user);
    await this.recordReputationEventForJob(saved, {
      eventType: 'EVALUATION_APPROVED',
      scoreDelta: 8,
      weight: 1,
      evidenceHash: saved.run?.deliverableHash ?? null,
      actorWallet: evaluatorWallet,
      metadata: saved.evaluation || {},
    });
    return saved;
  }

  async releaseJob(id: string, dto: ReleaseAcpJobDto = {}, user?: UserEntity) {
    const job = await this.getJobEntity(id);
    this.assertJobEvaluator(job, user);
    const previousStatus = job.status;
    if (job.status !== AcpJobStatus.APPROVED) {
      throw new BadRequestException('Job must be APPROVED before release');
    }
    this.assertResultSubmittedOnChain(job);
    const offering = await this.getOfferingEntity(job.offeringPublicId);
    const agent = await this.getAgentEntity(offering.agentPublicId);
    await this.assertConfirmedTxHash(dto.txHash, 'ACP escrow release', {
      subjectType: 'job',
      subjectPublicId: job.publicId,
      action: 'RELEASE_ESCROW',
    });
    if (dto.txHash) {
      await this.assertEscrowJobStatus(job.publicId, ['RELEASED']);
    }

    const tx = await this.walletService.createAcpEscrowApproveJobTr({
      jobId: job.publicId,
      walletAddress:
        dto.evaluatorWallet ||
        job.evaluation?.evaluatorWallet ||
        job.buyerWallet,
      evaluatorWallet:
        dto.evaluatorWallet ||
        job.evaluation?.evaluatorWallet ||
        job.buyerWallet,
      providerWallet: dto.providerWallet || agent.agentWalletPda,
      providerBps: job.quote.feePolicy.providerBps,
      platformBps: job.quote.feePolicy.platformBps,
      burnOrBuybackBps: job.quote.feePolicy.burnOrBuybackBps,
    });

    job.escrow = {
      ...(job.escrow || {}),
      release: tx,
      releaseTxHash: dto.txHash,
    };
    if (dto.txHash) {
      job.status = AcpJobStatus.RELEASED;
    }
    const saved = await this.jobRepository.save(job);
    await this.recordJobEvent({
      jobPublicId: saved.publicId,
      eventType: dto.txHash ? 'ESCROW_RELEASED' : 'ESCROW_RELEASE_PREPARED',
      actorUserId: user?.id ?? null,
      actorWallet:
        dto.evaluatorWallet ||
        job.evaluation?.evaluatorWallet ||
        job.buyerWallet,
      previousStatus,
      nextStatus: saved.status,
      txHash: dto.txHash || null,
      metadata: {
        releaseTxHash: dto.txHash,
        providerWallet: dto.providerWallet || agent.agentWalletPda,
        feePolicy: job.quote?.feePolicy,
      },
    });
    await this.recordSettlement({
      job: saved,
      settlementType: AcpSettlementType.RELEASE,
      status: dto.txHash
        ? AcpSettlementStatus.CONFIRMED
        : AcpSettlementStatus.PREPARED,
      txHash: dto.txHash || null,
      metadata: {
        providerWallet: dto.providerWallet || agent.agentWalletPda,
        evaluatorWallet:
          dto.evaluatorWallet ||
          job.evaluation?.evaluatorWallet ||
          job.buyerWallet,
        escrowAction: 'APPROVE_JOB',
      },
    });
    if (dto.txHash) {
      await this.enqueueBuybackBurn(saved, offering);
      await this.recordReputationEventForJob(saved, {
        eventType: 'ESCROW_RELEASED',
        scoreDelta: 4,
        weight: 1,
        settlementTx: dto.txHash,
        actorWallet:
          dto.evaluatorWallet ||
          job.evaluation?.evaluatorWallet ||
          job.buyerWallet,
        metadata: {
          totalUsdc: job.quote?.totalUsdc,
          providerAmountUsdc: job.quote?.providerAmountUsdc,
        },
      });
    }
    return this.presentJob(saved);
  }

  async refundJob(id: string, dto: RefundAcpJobDto = {}, user?: UserEntity) {
    const job = await this.getJobEntity(id);
    this.assertJobEvaluator(job, user);
    const previousStatus = job.status;
    if (
      ![
        AcpJobStatus.REJECTED,
        AcpJobStatus.EXPIRED,
        AcpJobStatus.DISPUTED,
      ].includes(job.status)
    ) {
      throw new BadRequestException(
        'Job must be REJECTED, EXPIRED, or DISPUTED before refund',
      );
    }
    if (job.status !== AcpJobStatus.EXPIRED) {
      this.assertResultSubmittedOnChain(job);
    }

    const isExpiredRefund = job.status === AcpJobStatus.EXPIRED;
    await this.assertConfirmedTxHash(
      dto.txHash,
      isExpiredRefund ? 'ACP escrow cancel expired job' : 'ACP escrow refund',
      {
        subjectType: 'job',
        subjectPublicId: job.publicId,
        action: isExpiredRefund ? 'CANCEL_EXPIRED_ESCROW' : 'REFUND_ESCROW',
      },
    );
    if (dto.txHash) {
      await this.assertEscrowJobStatus(
        job.publicId,
        isExpiredRefund ? ['EXPIRED'] : ['REFUNDED'],
      );
    }
    const tx = isExpiredRefund
      ? await this.walletService.createAcpEscrowCancelExpiredJobTr({
          jobId: job.publicId,
          walletAddress:
            dto.evaluatorWallet || dto.buyerWallet || job.buyerWallet,
          buyerWallet: dto.buyerWallet || job.buyerWallet,
        })
      : await this.walletService.createAcpEscrowRejectJobTr({
          jobId: job.publicId,
          walletAddress:
            dto.evaluatorWallet ||
            job.evaluation?.evaluatorWallet ||
            job.buyerWallet,
          buyerWallet: dto.buyerWallet || job.buyerWallet,
          reason: job.evaluation?.reason,
        });

    job.escrow = {
      ...(job.escrow || {}),
      refund: tx,
      refundAction: isExpiredRefund ? 'CANCEL_EXPIRED_JOB' : 'REJECT_JOB',
      refundTxHash: dto.txHash,
    };
    if (dto.txHash) {
      job.status = AcpJobStatus.REFUNDED;
    }
    const saved = await this.jobRepository.save(job);
    await this.recordJobEvent({
      jobPublicId: saved.publicId,
      eventType: dto.txHash ? 'ESCROW_REFUNDED' : 'ESCROW_REFUND_PREPARED',
      actorUserId: user?.id ?? null,
      actorWallet: dto.evaluatorWallet || dto.buyerWallet || job.buyerWallet,
      previousStatus,
      nextStatus: saved.status,
      txHash: dto.txHash || null,
      metadata: {
        refundAction: saved.escrow?.refundAction,
        reason: job.evaluation?.reason,
      },
    });
    await this.recordSettlement({
      job: saved,
      settlementType: isExpiredRefund
        ? AcpSettlementType.CANCEL_EXPIRED
        : AcpSettlementType.REFUND,
      status: dto.txHash
        ? AcpSettlementStatus.CONFIRMED
        : AcpSettlementStatus.PREPARED,
      txHash: dto.txHash || null,
      metadata: {
        buyerWallet: dto.buyerWallet || job.buyerWallet,
        evaluatorWallet: dto.evaluatorWallet || job.buyerWallet,
        escrowAction: saved.escrow?.refundAction,
        reason: job.evaluation?.reason,
      },
    });
    if (dto.txHash) {
      await this.recordReputationEventForJob(saved, {
        eventType: isExpiredRefund ? 'ESCROW_EXPIRED_REFUNDED' : 'ESCROW_REFUNDED',
        scoreDelta: -8,
        weight: 1,
        settlementTx: dto.txHash,
        actorWallet: dto.evaluatorWallet || dto.buyerWallet || job.buyerWallet,
        metadata: {
          totalUsdc: job.quote?.totalUsdc,
          refundAction: saved.escrow?.refundAction,
        },
      });
    }
    return this.presentJob(saved);
  }

  async getJob(id: string) {
    return this.presentJob(await this.getJobEntity(id));
  }

  async listJobEvents(id: string, user: UserEntity) {
    const job = await this.getJobEntity(id);
    this.assertJobParticipant(job, user);
    const events = await this.jobEventRepository.find({
      where: { jobPublicId: job.publicId },
      order: { createdAt: 'ASC' },
    });
    return events.map((event) => this.presentJobEvent(event));
  }

  async listJobEvaluations(id: string, user: UserEntity) {
    const job = await this.getJobEntity(id);
    this.assertJobParticipant(job, user);
    const evaluations = await this.evaluationRepository.find({
      where: { jobPublicId: job.publicId },
      order: { createdAt: 'ASC' },
    });
    return evaluations.map((evaluation) => this.presentEvaluation(evaluation));
  }

  async listJobSettlements(id: string, user: UserEntity) {
    const job = await this.getJobEntity(id);
    this.assertJobParticipant(job, user);
    const settlements = await this.settlementRepository.find({
      where: { jobPublicId: job.publicId },
      order: { createdAt: 'ASC' },
    });
    return settlements.map((settlement) => this.presentSettlement(settlement));
  }

  async listMyJobs(user: UserEntity) {
    const jobs = await this.jobRepository
      .createQueryBuilder('job')
      .where('job.buyerUserId = :userId', { userId: user.id })
      .orWhere('job.providerUserId = :userId', { userId: user.id })
      .orderBy('job.createdAt', 'DESC')
      .getMany();
    return jobs.map((job) => ({
      ...this.presentJob(job),
      roles: this.rolesForJob(job, user),
    }));
  }

  async reconcileExpiredJobs() {
    const now = Math.floor(Date.now() / 1000);
    const jobs = await this.jobRepository.find({
      where: {
        status: In([AcpJobStatus.FUNDED, AcpJobStatus.RUNNING]),
        deadlineUnix: LessThanOrEqual(now),
      },
      take: Number(process.env.ACP_RECONCILE_EXPIRED_LIMIT ?? 25),
    });

    for (const job of jobs) {
      const previousStatus = job.status;
      job.status = AcpJobStatus.EXPIRED;
      await this.jobRepository.save(job);
      await this.recordJobEvent({
        jobPublicId: job.publicId,
        eventType: 'JOB_EXPIRED',
        previousStatus,
        nextStatus: job.status,
        metadata: {
          deadlineUnix: job.deadlineUnix,
          reconciledAt: new Date().toISOString(),
        },
      });
    }

    return { scannedAt: new Date().toISOString(), expired: jobs.length };
  }

  async getJobBuybackBurn(jobId: string) {
    const job = await this.getJobEntity(jobId);
    const buyback = await this.buybackBurnRepository.findOne({
      where: { jobPublicId: job.publicId },
      order: { createdAt: 'DESC' },
    });
    return buyback ? this.presentBuybackBurn(buyback) : null;
  }

  async getBuybackBurn(id: string) {
    return this.presentBuybackBurn(await this.getBuybackBurnEntity(id));
  }

  async getTransactionReceipt(txHash: string) {
    return this.walletService.getAcpTxReceipt(txHash);
  }

  async recordBuybackSwapSubmitted(
    id: string,
    dto: RecordAcpBuybackSwapDto,
    user: UserEntity,
  ) {
    const buyback = await this.getBuybackBurnEntity(id);
    await this.assertBuybackActor(buyback, user);
    if (buyback.status !== AcpBuybackBurnStatus.SWAP_TX_READY) {
      throw new BadRequestException(
        'Buyback must be SWAP_TX_READY before recording swap submission',
      );
    }

    await this.assertConfirmedTxHash(dto.txHash, 'ACP buyback swap', {
      subjectType: 'buyback_burn',
      subjectPublicId: buyback.publicId,
      action: 'BUYBACK_SWAP',
    });
    buyback.swapTxHash = dto.txHash;
    buyback.status = AcpBuybackBurnStatus.SWAP_SUBMITTED;
    buyback.errorMessage = null;
    buyback.metadata = {
      ...(buyback.metadata || {}),
      burnAmountRaw: dto.burnAmountRaw,
      swapSubmittedAt: new Date().toISOString(),
    };
    let saved = await this.buybackBurnRepository.save(buyback);
    try {
      saved = await this.prepareBuybackBurnTransaction(saved, dto.burnAmountRaw);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `[ACP buyback] ${saved.publicId} burn transaction preparation failed after swap submission: ${message}`,
      );
      saved.errorMessage = message;
      saved.metadata = {
        ...(saved.metadata || {}),
        burnPreparationFailedAt: new Date().toISOString(),
      };
      saved = await this.buybackBurnRepository.save(saved);
    }
    await this.recordJobEvent({
      jobPublicId: saved.jobPublicId,
      eventType: 'BUYBACK_SWAP_SUBMITTED',
      actorUserId: user.id,
      txHash: dto.txHash,
      metadata: {
        buybackId: saved.publicId,
        burnAmountRaw: dto.burnAmountRaw,
        status: saved.status,
      },
    });
    return this.presentBuybackBurn(saved);
  }

  private async prepareBuybackBurnTransaction(
    buyback: AcpBuybackBurnEntity,
    burnAmountRaw: string,
  ) {
    const executorWallet = process.env.ACP_BUYBACK_EXECUTOR_WALLET;
    if (!executorWallet) {
      throw new Error('ACP_BUYBACK_EXECUTOR_WALLET is required');
    }
    if (!burnAmountRaw) {
      throw new Error('burnAmountRaw is required after swap submission');
    }

    const burnTransaction = await this.walletService.createAcpBurnTokenTr({
      ownerWallet: executorWallet,
      tokenMint: buyback.linkedTokenMint,
      amountRaw: String(burnAmountRaw),
    });

    buyback.status = AcpBuybackBurnStatus.BURN_TX_READY;
    buyback.errorMessage = null;
    buyback.metadata = {
      ...(buyback.metadata || {}),
      burnAmountRaw: String(burnAmountRaw),
      burnTransaction,
      burnPreparedAt: new Date().toISOString(),
      note:
        'Burn transaction is prepared. Sign/send it from the buyback executor, then record burnTxHash and mark COMPLETED.',
    };
    return this.buybackBurnRepository.save(buyback);
  }

  async recordBuybackBurnSubmitted(
    id: string,
    dto: RecordAcpBuybackBurnDto,
    user: UserEntity,
  ) {
    const buyback = await this.getBuybackBurnEntity(id);
    await this.assertBuybackActor(buyback, user);
    if (
      ![
        AcpBuybackBurnStatus.BURN_TX_READY,
        AcpBuybackBurnStatus.BURN_SUBMITTED,
      ].includes(buyback.status)
    ) {
      throw new BadRequestException(
        'Buyback must be BURN_TX_READY before recording burn submission',
      );
    }

    await this.assertConfirmedTxHash(dto.txHash, 'ACP buyback burn', {
      subjectType: 'buyback_burn',
      subjectPublicId: buyback.publicId,
      action: 'TOKEN_BURN',
    });
    buyback.burnTxHash = dto.txHash;
    buyback.status = AcpBuybackBurnStatus.COMPLETED;
    buyback.errorMessage = null;
    buyback.metadata = {
      ...(buyback.metadata || {}),
      burnSubmittedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
    };
    const saved = await this.buybackBurnRepository.save(buyback);
    await this.recordJobEvent({
      jobPublicId: saved.jobPublicId,
      eventType: 'BUYBACK_BURN_COMPLETED',
      actorUserId: user.id,
      txHash: dto.txHash,
      metadata: {
        buybackId: saved.publicId,
        status: saved.status,
        linkedTokenMint: saved.linkedTokenMint,
      },
    });
    return this.presentBuybackBurn(saved);
  }

  private async quoteForOffering(
    offering: AcpOfferingEntity,
  ): Promise<AcpJobQuote> {
    const feePolicy = await this.resolveActiveFeePolicy();
    this.assertFeePolicy(feePolicy);
    const priceUsdc = Number(offering.priceUsdc);
    return {
      offeringId: offering.publicId,
      priceUsdc,
      totalUsdc: priceUsdc,
      providerAmountUsdc: this.applyBps(priceUsdc, feePolicy.providerBps),
      platformAmountUsdc: this.applyBps(priceUsdc, feePolicy.platformBps),
      burnOrBuybackAmountUsdc: this.applyBps(
        priceUsdc,
        feePolicy.burnOrBuybackBps,
      ),
      evaluatorAmountUsdc: this.applyBps(priceUsdc, feePolicy.evaluatorBps),
      feePolicy: {
        id: feePolicy.id,
        policyKey: feePolicy.policyKey,
        version: feePolicy.version,
        source: feePolicy.source,
        providerBps: feePolicy.providerBps,
        platformBps: feePolicy.platformBps,
        burnOrBuybackBps: feePolicy.burnOrBuybackBps,
        evaluatorBps: feePolicy.evaluatorBps,
      },
      settlementAsset: 'USDC',
      network: 'solana-devnet',
    };
  }

  private applyBps(amount: number, bps: number): number {
    return Number(((amount * bps) / 10000).toFixed(6));
  }

  private assertFeePolicy(policy: {
    providerBps: number;
    platformBps: number;
    burnOrBuybackBps: number;
    evaluatorBps: number;
  }) {
    const total =
      policy.providerBps +
      policy.platformBps +
      policy.burnOrBuybackBps +
      policy.evaluatorBps;
    if (total !== 10000) {
      throw new BadRequestException(
        `ACP fee policy must sum to 10000 bps, got ${total}`,
      );
    }
  }

  private async resolveActiveFeePolicy(): Promise<ResolvedAcpFeePolicy> {
    const now = new Date();
    const policy = await this.feePolicyRepository
      .createQueryBuilder('policy')
      .where('policy.network = :network', { network: 'solana-devnet' })
      .andWhere('policy.status = :status', {
        status: AcpFeePolicyStatus.ACTIVE,
      })
      .andWhere('policy.effectiveFrom <= :now', { now })
      .andWhere(
        '(policy.effectiveUntil IS NULL OR policy.effectiveUntil > :now)',
        { now },
      )
      .orderBy('policy.version', 'DESC')
      .addOrderBy('policy.effectiveFrom', 'DESC')
      .getOne();

    if (!policy) return this.defaultFeePolicy();

    return {
      id: policy.publicId,
      policyKey: policy.policyKey,
      version: policy.version,
      source: 'db',
      providerBps: policy.providerBps,
      platformBps: policy.platformBps,
      burnOrBuybackBps: policy.burnOrBuybackBps,
      evaluatorBps: policy.evaluatorBps,
      network: 'solana-devnet',
      effectiveFrom: policy.effectiveFrom,
      effectiveUntil: policy.effectiveUntil,
    };
  }

  private defaultFeePolicy(): ResolvedAcpFeePolicy {
    return {
      id: null,
      policyKey: 'env-default',
      version: 0,
      source: 'env',
      providerBps: this.providerBps,
      platformBps: this.platformBps,
      burnOrBuybackBps: this.burnOrBuybackBps,
      evaluatorBps: this.evaluatorBps,
      network: 'solana-devnet',
      effectiveFrom: null,
      effectiveUntil: null,
    };
  }

  private assertOfferingHandlerReady(
    status: AcpOfferingStatus,
    offering: {
      handlerVersionId?: string | null;
      handlerArtifactUri?: string | null;
      handlerArtifactHash?: string | null;
    },
  ) {
    if (status !== AcpOfferingStatus.PUBLIC) return;
    if (process.env.ACP_AGENT_RUN_MOCK === 'true') return;
    if (
      offering.handlerVersionId &&
      offering.handlerArtifactUri &&
      offering.handlerArtifactHash
    ) {
      return;
    }
    throw new BadRequestException(
      'PUBLIC ACP offerings require a packaged idolly-agent handler artifact before devnet jobs can run',
    );
  }

  private assertOfferingPricePolicy(offering: {
    title?: string | null;
    category?: string | null;
    tags?: string[] | null;
    priceUsdc: number;
  }) {
    const text = [
      offering.title,
      offering.category,
      ...(offering.tags || []),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    const requiresMinimum = text.includes('image') || text.includes('music');
    if (requiresMinimum && offering.priceUsdc < 1) {
      throw new BadRequestException('Image and music ACP jobs require at least 1 USDC');
    }
  }

  private assertResultSubmittedOnChain(job: AcpJobEntity) {
    if (job.run?.submitTxHash) return;
    throw new BadRequestException(
      'Confirm the ACP submit_result transaction before evaluator settlement',
    );
  }

  private async getOwnedAgentEntity(id: string, user: UserEntity) {
    const agent = await this.getAgentEntity(id);
    if (agent.ownerUserId !== user.id) {
      throw new ForbiddenException(
        'Only the agent owner can perform this action',
      );
    }
    return agent;
  }

  private async getAgentEntity(id: string) {
    const agent = await this.agentRepository.findOne({
      where: { publicId: id },
    });
    if (!agent) throw new NotFoundException(`ACP agent not found: ${id}`);
    return agent;
  }

  private async getProviderProfileEntity(id: string) {
    const profile = await this.providerProfileRepository.findOne({
      where: { publicId: id },
    });
    if (!profile) {
      throw new NotFoundException(`ACP provider profile not found: ${id}`);
    }
    return profile;
  }

  private async getOwnedProviderProfileEntity(
    id: string,
    user: UserEntity,
  ) {
    const profile = await this.getProviderProfileEntity(id);
    if (profile.ownerUserId !== user.id) {
      throw new ForbiddenException(
        'Only the provider profile owner can perform this action',
      );
    }
    return profile;
  }

  private async getProviderProfileAgent(profile: AcpProviderProfileEntity) {
    if (profile.agentPublicId) {
      return this.getAgentEntity(profile.agentPublicId);
    }
    const agent = await this.agentRepository.findOne({
      where: { agentAsset: profile.metaplexAgentAsset },
    });
    if (!agent) {
      throw new BadRequestException(
        'Provider profile is missing its trade-local Metaplex Agent record',
      );
    }
    return agent;
  }

  private async resolveOfferingProvider(
    dto: CreateAcpOfferingDto,
    user: UserEntity,
    status: AcpOfferingStatus,
  ): Promise<ResolvedOfferingProvider> {
    if (dto.providerProfileId) {
      const providerProfile = await this.getOwnedProviderProfileEntity(
        dto.providerProfileId,
        user,
      );
      if (providerProfile.status !== AcpProviderProfileStatus.ACTIVATED) {
        throw new BadRequestException(
          'Activate Agent Commerce before publishing job offerings',
        );
      }
      const agent = await this.getProviderProfileAgent(providerProfile);
      return {
        agent,
        providerProfile,
        providerName: providerProfile.tokenName,
        providerAgentAsset: providerProfile.metaplexAgentAsset,
        linkedTokenMint: providerProfile.linkedTokenMint,
        linkedTokenSymbol: providerProfile.tokenSymbol,
      };
    }

    if (!dto.agentId) {
      throw new BadRequestException(
        'Publish Offering requires an activated provider profile',
      );
    }

    const agent = await this.getOwnedAgentEntity(dto.agentId, user);
    const binding = await this.getLinkedBinding(agent.publicId);
    if (status === AcpOfferingStatus.PUBLIC && !binding) {
      throw new BadRequestException(
        'Confirm the Meteora DBC utility token link before publishing job offerings',
      );
    }
    if (status === AcpOfferingStatus.PUBLIC && binding) {
      this.assertCanonicalTokenBinding(binding);
    }

    return {
      agent,
      providerProfile: null,
      providerName: agent.name,
      providerAgentAsset: agent.agentAsset,
      linkedTokenMint: binding?.tokenMint ?? null,
      linkedTokenSymbol: binding?.tokenSymbol ?? null,
    };
  }

  private async getOfferingEntity(id: string) {
    const offering = await this.offeringRepository.findOne({
      where: { publicId: id },
    });
    if (!offering) throw new NotFoundException(`ACP offering not found: ${id}`);
    return offering;
  }

  private async getJobEntity(id: string) {
    const job = await this.jobRepository.findOne({ where: { publicId: id } });
    if (!job) throw new NotFoundException(`ACP job not found: ${id}`);
    return job;
  }

  private assertJobBuyer(job: AcpJobEntity, user?: UserEntity) {
    if (user?.id && job.buyerUserId === user.id) return;
    throw new ForbiddenException(
      'Only the ACP job buyer can perform this action',
    );
  }

  private assertJobParticipant(job: AcpJobEntity, user?: UserEntity) {
    if (user?.id && [job.buyerUserId, job.providerUserId].includes(user.id))
      return;
    throw new ForbiddenException(
      'Only the ACP job buyer or provider can perform this action',
    );
  }

  private assertJobEvaluator(job: AcpJobEntity, user?: UserEntity) {
    if (user?.id && job.buyerUserId === user.id) return;
    throw new ForbiddenException(
      'Only the ACP job evaluator can perform this action',
    );
  }

  private rolesForJob(job: AcpJobEntity, user: UserEntity) {
    const roles: Array<'BUYER' | 'SELLER' | 'EVALUATOR'> = [];
    if (job.buyerUserId === user.id) {
      roles.push('BUYER', 'EVALUATOR');
    }
    if (job.providerUserId === user.id) {
      roles.push('SELLER');
    }
    return roles;
  }

  private assertWalletBindingVerification(walletResponse: {
    success?: boolean;
    verification?: Record<string, any>;
  }) {
    if (walletResponse.success) return;
    const verification = walletResponse.verification || {};
    const failed = Object.entries(verification)
      .filter(([, value]) => value === false)
      .map(([key]) => key);
    throw new BadRequestException(
      `ACP token binding verification failed: ${
        failed.join(', ') || 'unknown'
      }`,
    );
  }

  private assertCanonicalTokenBinding(binding: AcpAgentTokenBindingEntity) {
    if (binding.agentTokenBindingPda) return;
    if (process.env.ACP_ALLOW_MEMO_TOKEN_BINDING === 'true') return;
    throw new BadRequestException(
      'Confirmed ACP job commerce requires a canonical AgentTokenBinding PDA; set ACP_AGENT_TOKEN_BINDING_PROGRAM_ID and confirm the link transaction on devnet',
    );
  }

  private async assertBindingAccountConfirmed(
    binding: AcpAgentTokenBindingEntity,
  ) {
    if (process.env.ACP_ALLOW_MEMO_TOKEN_BINDING === 'true') return;
    this.assertCanonicalTokenBinding(binding);
    const lookup = await this.walletService.getAcpTokenAgentBinding(
      binding.tokenMint,
      binding.agentAsset,
    );
    if (!lookup?.tokenMintExists) {
      throw new BadRequestException(
        'Linked ACP token mint was not found on devnet',
      );
    }
    if (!lookup?.accountExists) {
      throw new BadRequestException(
        'AgentTokenBinding account was not found on devnet after link tx confirmation',
      );
    }
    if (lookup.agentTokenBindingPda !== binding.agentTokenBindingPda) {
      throw new BadRequestException(
        'AgentTokenBinding PDA lookup does not match the stored binding intent',
      );
    }
  }

  private async assertEscrowJobStatus(jobId: string, statuses: string[]) {
    if (process.env.ACP_SKIP_ESCROW_ACCOUNT_VERIFICATION === 'true') return;
    const lookup = await this.walletService.getAcpEscrowJob(jobId);
    if (lookup?.requiresProgramDeploy) {
      throw new BadRequestException(
        'ACP escrow program is not configured on devnet',
      );
    }
    if (!lookup?.accountExists) {
      throw new BadRequestException(
        `ACP escrow job account was not found on devnet: ${jobId}`,
      );
    }
    if (lookup.status && !statuses.includes(lookup.status)) {
      throw new BadRequestException(
        `ACP escrow job status is ${lookup.status}; expected ${statuses.join(
          ' or ',
        )}`,
      );
    }
  }

  private async getBuybackBurnEntity(id: string) {
    const buyback = await this.buybackBurnRepository.findOne({
      where: { publicId: id },
    });
    if (!buyback)
      throw new NotFoundException(`ACP buyback/burn not found: ${id}`);
    return buyback;
  }

  private async assertBuybackActor(
    buyback: AcpBuybackBurnEntity,
    user: UserEntity,
  ) {
    const job = await this.getJobEntity(buyback.jobPublicId);
    if (job.providerUserId === user.id || job.buyerUserId === user.id) return;
    throw new ForbiddenException(
      'Only the job buyer or provider can update buyback/burn proof',
    );
  }

  private async assertConfirmedTxHash(
    txHash: string | null | undefined,
    label: string,
    metadata?: {
      subjectType: string;
      subjectPublicId: string;
      action: string;
    },
  ) {
    if (!txHash) return;
    if (process.env.ACP_SKIP_TX_RECEIPT_VERIFICATION === 'true') return;

    const receipt = await this.walletService.getAcpTxReceipt(txHash);
    if (metadata) {
      await this.recordChainReceipt(
        txHash,
        metadata,
        receipt || { found: false },
      );
    }
    if (!receipt?.found) {
      throw new BadRequestException(`${label} tx was not found on devnet`);
    }
    if (!receipt.successful) {
      throw new BadRequestException(`${label} tx failed on devnet`);
    }
  }

  private async recordChainReceipt(
    txHash: string,
    metadata: {
      subjectType: string;
      subjectPublicId: string;
      action: string;
    },
    receipt: Record<string, any>,
  ) {
    const existing = await this.chainReceiptRepository.findOne({
      where: {
        subjectType: metadata.subjectType,
        subjectPublicId: metadata.subjectPublicId,
        action: metadata.action,
        txHash,
      },
    });
    const payload = {
      subjectType: metadata.subjectType,
      subjectPublicId: metadata.subjectPublicId,
      action: metadata.action,
      txHash,
      network: receipt.network || 'solana-devnet',
      found: Boolean(receipt.found),
      successful: Boolean(receipt.successful),
      slot: receipt.slot ?? null,
      confirmationStatus: receipt.confirmationStatus ?? null,
      confirmations: receipt.confirmations ?? null,
      blockTime: receipt.blockTime ?? null,
      fee: receipt.fee ?? null,
      err: receipt.err ?? null,
      rawReceipt: receipt,
    };
    if (existing) {
      await this.chainReceiptRepository.update(existing.id, payload);
      return;
    }
    await this.chainReceiptRepository.save({
      publicId: `acp_receipt_${randomUUID()}`,
      ...payload,
    });
  }

  private async recordJobEvent(params: {
    jobPublicId: string;
    eventType: string;
    actorUserId?: number | null;
    actorWallet?: string | null;
    previousStatus?: AcpJobStatus | string | null;
    nextStatus?: AcpJobStatus | string | null;
    txHash?: string | null;
    metadata?: Record<string, any> | null;
  }) {
    await this.jobEventRepository.save({
      publicId: `acp_job_event_${randomUUID()}`,
      jobPublicId: params.jobPublicId,
      eventType: params.eventType,
      actorUserId: params.actorUserId ?? null,
      actorWallet: params.actorWallet ?? null,
      previousStatus: params.previousStatus ?? null,
      nextStatus: params.nextStatus ?? null,
      txHash: params.txHash ?? null,
      metadata: params.metadata ?? null,
    });
  }

  private async recordEvaluation(
    job: AcpJobEntity,
    dto: EvaluateAcpJobDto,
    user?: UserEntity,
  ) {
    await this.evaluationRepository.save({
      publicId: `acp_evaluation_${randomUUID()}`,
      jobPublicId: job.publicId,
      evaluatorUserId: user?.id ?? null,
      evaluatorWallet: dto.evaluatorWallet ?? null,
      decision:
        dto.decision === 'APPROVED'
          ? AcpEvaluationDecision.APPROVED
          : AcpEvaluationDecision.REJECTED,
      score: dto.score ?? null,
      reason: dto.reason ?? null,
      deliverableHash: job.run?.deliverableHash ?? null,
      submitTxHash: job.run?.submitTxHash ?? null,
      metadata: {
        runId: job.run?.runId,
        evaluatedAt: job.evaluation?.evaluatedAt,
      },
    });
  }

  private async recordReputationEventForJob(
    job: AcpJobEntity,
    params: {
      eventType: string;
      scoreDelta: number;
      weight: number;
      evidenceUri?: string | null;
      evidenceHash?: string | null;
      actorWallet?: string | null;
      settlementTx?: string | null;
      metadata?: Record<string, any> | null;
    },
  ) {
    const providerProfile = await this.resolveJobProviderProfile(job);
    if (!providerProfile) return;

    const event = await this.reputationEventRepository.save({
      publicId: `acp_rep_event_${randomUUID()}`,
      providerProfileId: providerProfile.publicId,
      metaplexAgentAsset: providerProfile.metaplexAgentAsset,
      linkedTokenMint: providerProfile.linkedTokenMint,
      jobId: job.publicId,
      eventType: params.eventType,
      scoreDelta: params.scoreDelta.toFixed(4),
      weight: params.weight.toFixed(4),
      evidenceUri: params.evidenceUri ?? null,
      evidenceHash: params.evidenceHash ?? null,
      actorWallet: params.actorWallet ?? null,
      settlementTx: params.settlementTx ?? null,
      metadata: params.metadata ?? null,
    });

    await this.recordReputationSnapshot(providerProfile, event);
  }

  private async resolveJobProviderProfile(job: AcpJobEntity) {
    if (job.providerProfileId) {
      return this.providerProfileRepository.findOne({
        where: { publicId: job.providerProfileId },
      });
    }
    return this.providerProfileRepository.findOne({
      where: [
        { metaplexAgentAsset: job.providerAgentAsset },
        { linkedTokenMint: job.linkedTokenMint },
      ],
    });
  }

  private async recordReputationSnapshot(
    providerProfile: AcpProviderProfileEntity,
    savedEvent: AcpReputationEventEntity,
  ) {
    const storedEvents =
      (await this.reputationEventRepository.find({
        where: { providerProfileId: providerProfile.publicId },
        order: { createdAt: 'ASC' },
      })) || [];
    const events = storedEvents.some(
      (event) => event.publicId === savedEvent.publicId,
    )
      ? storedEvents
      : [...storedEvents, savedEvent];

    const weightedDelta = events.reduce(
      (sum, event) =>
        sum + Number(event.scoreDelta || 0) * Number(event.weight || 1),
      0,
    );
    const score = Math.max(0, Math.min(100, 50 + weightedDelta));
    const releases = events.filter(
      (event) => event.eventType === 'ESCROW_RELEASED',
    );
    const refunds = events.filter((event) =>
      event.eventType.includes('REFUNDED'),
    );
    const disputes = events.filter((event) =>
      event.eventType.includes('DISPUTED'),
    );
    const approvals = events.filter(
      (event) => event.eventType === 'EVALUATION_APPROVED',
    ).length;
    const rejections = events.filter(
      (event) => event.eventType === 'EVALUATION_REJECTED',
    ).length;
    const closedJobs = releases.length + refunds.length + disputes.length;
    const totalUsdcSettled = releases.reduce(
      (sum, event) => sum + Number(event.metadata?.totalUsdc || 0),
      0,
    );
    const snapshotCore = {
      providerProfileId: providerProfile.publicId,
      metaplexAgentAsset: providerProfile.metaplexAgentAsset,
      linkedTokenMint: providerProfile.linkedTokenMint,
      score: score.toFixed(4),
      grade: this.reputationGrade(score),
      jobsCompleted: releases.length,
      totalUsdcSettled: totalUsdcSettled.toFixed(6),
      successRate: this.rate(releases.length, closedJobs).toFixed(4),
      refundRate: this.rate(refunds.length, closedJobs).toFixed(4),
      disputeRate: this.rate(disputes.length, closedJobs).toFixed(4),
      evaluatorPassRate: this.rate(approvals, approvals + rejections).toFixed(4),
      avgDeliverySeconds: 0,
      proofTx: null,
    };

    await this.reputationSnapshotRepository.save({
      publicId: `acp_rep_snapshot_${randomUUID()}`,
      ...snapshotCore,
      snapshotHash: this.hashJson(snapshotCore),
    });
  }

  private rate(numerator: number, denominator: number) {
    if (denominator <= 0) return 0;
    return numerator / denominator;
  }

  private reputationGrade(score: number) {
    if (score >= 90) return 'S';
    if (score >= 80) return 'A';
    if (score >= 70) return 'B';
    if (score >= 60) return 'C';
    if (score >= 50) return 'D';
    return 'F';
  }

  private async resolveAcpRunFaceReferenceUrl(
    job: AcpJobEntity,
    offering: AcpOfferingEntity,
    agent: AcpAgentProfileEntity,
  ) {
    const providerProfileId = job.providerProfileId || offering.providerProfileId;
    if (providerProfileId) {
      const providerProfile = await this.providerProfileRepository.findOne({
        where: { publicId: providerProfileId },
      });
      if (providerProfile?.tokenImage) {
        return providerProfile.tokenImage;
      }
    }
    return agent.imageUrl || null;
  }

  private async recordHandlerVersion(offering: AcpOfferingEntity) {
    if (
      !offering.handlerVersionId ||
      !offering.handlerArtifactUri ||
      !offering.handlerArtifactHash
    ) {
      return;
    }

    const existing = await this.handlerVersionRepository.findOne({
      where: { handlerVersionId: offering.handlerVersionId },
    });
    const payload = {
      handlerVersionId: offering.handlerVersionId,
      offeringPublicId: offering.publicId,
      agentPublicId: offering.agentPublicId,
      providerUserId: offering.providerUserId,
      artifactUri: offering.handlerArtifactUri,
      artifactHash: offering.handlerArtifactHash,
      language: 'PYTHON',
      status: AcpHandlerVersionStatus.PUBLISHED,
      inputSchema: offering.inputSchema || null,
      outputPreview: offering.outputPreview || null,
      metadata: {
        offeringStatus: String(offering.status),
        providerProfileId: offering.providerProfileId,
        linkedTokenMint: offering.linkedTokenMint,
      },
    };
    if (existing) {
      await this.handlerVersionRepository.save(
        Object.assign(existing, payload),
      );
      return;
    }
    await this.handlerVersionRepository.save({
      publicId: `acp_handler_${randomUUID()}`,
      ...payload,
    });
  }

  private async recordAgentRegistryReceipt(
    agent: AcpAgentProfileEntity,
    receipt: Record<string, any> | null | undefined,
    source: string,
  ) {
    const existing = await this.registryReceiptRepository.findOne({
      where: { agentPublicId: agent.publicId },
      order: { createdAt: 'DESC' },
    });
    const payload = {
      agentPublicId: agent.publicId,
      agentAsset: agent.agentAsset,
      agentIdentityPda: agent.agentIdentityPda,
      agentWalletPda: agent.agentWalletPda,
      registryStatus: agent.registryStatus,
      registrationUri: receipt?.registrationUri ?? null,
      nftMetadataUri: receipt?.nftMetadataUri ?? null,
      source,
      rawReceipt: receipt || null,
    };
    if (existing) {
      await this.registryReceiptRepository.save(
        Object.assign(existing, payload),
      );
      return;
    }
    await this.registryReceiptRepository.save({
      publicId: `acp_registry_${randomUUID()}`,
      ...payload,
    });
  }

  private async recordExecutionDelegation(params: {
    job: AcpJobEntity;
    offering: AcpOfferingEntity;
    runId: string;
    executionGrant: string;
    artifactHash: string;
    priceSnapshotHash: string;
    expiresAt: string;
    status: AcpExecutionDelegationStatus;
    metadata?: Record<string, any> | null;
  }) {
    await this.executionDelegationRepository.save({
      publicId: `acp_delegation_${randomUUID()}`,
      jobPublicId: params.job.publicId,
      runId: params.runId,
      offeringPublicId: params.offering.publicId,
      providerAgentAsset: params.job.providerAgentAsset,
      linkedTokenMint: params.job.linkedTokenMint,
      handlerVersionId: params.offering.handlerVersionId ?? null,
      artifactHash: params.artifactHash,
      priceSnapshotHash: params.priceSnapshotHash,
      grantHash: createHash('sha256')
        .update(params.executionGrant)
        .digest('hex'),
      expiresAt: new Date(params.expiresAt),
      status: params.status,
      metadata: {
        ...(params.metadata || {}),
        settlementAsset: 'USDC',
      },
    });
  }

  private async recordSettlement(params: {
    job: AcpJobEntity;
    settlementType: AcpSettlementType;
    status: AcpSettlementStatus;
    txHash?: string | null;
    metadata?: Record<string, any> | null;
  }) {
    const quote = params.job.quote || {};
    const isRelease = params.settlementType === AcpSettlementType.RELEASE;
    await this.settlementRepository.save({
      publicId: `acp_settlement_${randomUUID()}`,
      jobPublicId: params.job.publicId,
      settlementType: params.settlementType,
      status: params.status,
      totalUsdc: this.usdcDecimal(quote.totalUsdc),
      providerAmountUsdc: this.usdcDecimal(
        isRelease ? quote.providerAmountUsdc : 0,
      ),
      platformAmountUsdc: this.usdcDecimal(
        isRelease ? quote.platformAmountUsdc : 0,
      ),
      buybackAmountUsdc: this.usdcDecimal(
        isRelease ? quote.burnOrBuybackAmountUsdc : 0,
      ),
      evaluatorAmountUsdc: this.usdcDecimal(
        isRelease ? quote.evaluatorAmountUsdc : 0,
      ),
      txHash: params.txHash ?? null,
      feePolicy: quote.feePolicy || null,
      metadata: {
        ...(params.metadata || {}),
        buyerRefundUsdc: isRelease ? undefined : quote.totalUsdc,
      },
    });
  }

  private usdcDecimal(value: unknown) {
    return Number(value || 0).toFixed(6);
  }

  private async getActiveBinding(agentPublicId: string) {
    return this.bindingRepository.findOne({
      where: {
        agentPublicId,
        status: Not(AcpAgentTokenBindingStatus.SUPERSEDED),
      },
      order: { createdAt: 'DESC' },
    });
  }

  private async getLinkedBinding(agentPublicId: string) {
    return this.bindingRepository.findOne({
      where: {
        agentPublicId,
        status: AcpAgentTokenBindingStatus.LINKED,
      },
      order: { createdAt: 'DESC' },
    });
  }

  private async ensureTokenFirstAgentProfile(params: {
    pool: DbcPoolEntity;
    user: UserEntity;
    agentAsset: string;
    agentIdentityPda: string;
    agentWalletPda: string;
    registryReceipt: Record<string, any>;
  }) {
    const existingByAsset = await this.agentRepository.findOne({
      where: { agentAsset: params.agentAsset },
    });
    if (existingByAsset) return existingByAsset;

    const baseSlug = this.normalizeSlug(
      params.pool.twitter || params.pool.tokenSymbol || params.pool.tokenName,
    );
    const slug = await this.uniqueAgentSlug(
      params.user.id,
      `${baseSlug}-${params.pool.tokenMint.slice(0, 6).toLowerCase()}`,
    );

    const agent = await this.agentRepository.save({
      publicId: `acp_agent_${randomUUID()}`,
      ownerUserId: params.user.id,
      name: params.pool.tokenName,
      slug,
      bio:
        params.pool.tokenDescription ||
        `${params.pool.tokenName} ACP agent attached to its Meteora DBC token.`,
      imageUrl: params.pool.tokenImage || null,
      services: ['agent-commerce', 'meteora-dbc', 'token-linked'],
      agentAsset: params.agentAsset,
      agentIdentityPda: params.agentIdentityPda,
      agentWalletPda: params.agentWalletPda,
      registryStatus: params.registryReceipt.registryStatus || 'PENDING',
      tokenBindingStatus: AcpAgentTokenBindingStatus.PENDING_LINK,
      registryReceipt: {
        ...params.registryReceipt,
        source: 'meteora-dbc-token-first',
        tokenMint: params.pool.tokenMint,
        dbcPoolAddress: params.pool.poolAddress,
      },
    });
    await this.recordAgentRegistryReceipt(
      agent,
      agent.registryReceipt || params.registryReceipt,
      'meteora-dbc-token-first',
    );
    return agent;
  }

  private async uniqueAgentSlug(ownerUserId: number, baseSlug: string) {
    let slug = baseSlug || `agent-${randomUUID().slice(0, 8)}`;
    for (let i = 0; i < 20; i += 1) {
      const candidate = i === 0 ? slug : `${baseSlug}-${i + 1}`;
      const existing = await this.agentRepository.findOne({
        where: { ownerUserId, slug: candidate },
      });
      if (!existing) return candidate;
    }
    return `${slug}-${randomUUID().slice(0, 8)}`;
  }

  private normalizeSlug(value?: string | null) {
    const slug = (value || 'agent')
      .replace(/^@/, '')
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    return slug || 'agent';
  }

  private async findPoolForProviderActivation(
    dto: ActivateAcpProviderProfileDto,
  ) {
    const qb = this.poolRepository
      .createQueryBuilder('pool')
      .leftJoinAndSelect('pool.dammPool', 'dammPool');

    if (dto.tokenMint) {
      qb.where('pool.tokenMint = :tokenMint', { tokenMint: dto.tokenMint });
    } else {
      qb.where('pool.nftAddress = :metaplexAgentAsset', {
        metaplexAgentAsset: dto.metaplexAgentAsset,
      });
    }

    const pool = await qb.getOne();
    if (!pool) {
      throw new BadRequestException(
        'DBC token with a Metaplex Agent registry record was not found in trade',
      );
    }
    return pool;
  }

  private async findPoolForBinding(dto: LinkAcpTokenDto) {
    const qb = this.poolRepository
      .createQueryBuilder('pool')
      .leftJoinAndSelect('pool.dammPool', 'dammPool')
      .where('pool.tokenMint = :tokenMint', { tokenMint: dto.tokenMint });

    if (dto.dbcPoolAddress) {
      qb.andWhere('pool.poolAddress = :poolAddress', {
        poolAddress: dto.dbcPoolAddress,
      });
    }

    const pool = await qb.getOne();
    if (!pool) {
      throw new BadRequestException(
        'Token must exist in Idolly DBC pool DB before it can be linked',
      );
    }
    return pool;
  }

  private async assertCanBindPool(pool: DbcPoolEntity, user: UserEntity) {
    if (pool.creatorUserId === user.id) return;

    const xConnection = await this.xConnectionRepository.findOne({
      where: {
        poolId: pool.id,
        userId: user.id,
        status: XConnectionStatus.VERIFIED,
      },
    });
    if (xConnection) return;

    throw new ForbiddenException(
      'Only the token creator or verified X owner can link this DBC token',
    );
  }

  private async assertTokenNotAlreadyLinked(tokenMint: string) {
    const existing = await this.bindingRepository.findOne({
      where: {
        tokenMint,
        status: Not(AcpAgentTokenBindingStatus.SUPERSEDED),
      },
    });
    if (existing) {
      throw new BadRequestException(
        `Token already linked to ACP agent: ${existing.agentPublicId}`,
      );
    }
  }

  private async presentAgent(agent: AcpAgentProfileEntity) {
    const binding = await this.getActiveBinding(agent.publicId);
    return {
      id: agent.publicId,
      ownerUserId: agent.ownerUserId,
      name: agent.name,
      slug: agent.slug,
      bio: agent.bio,
      imageUrl: agent.imageUrl,
      services: agent.services || [],
      agentAsset: agent.agentAsset,
      agentIdentityPda: agent.agentIdentityPda,
      agentWalletPda: agent.agentWalletPda,
      registryStatus: agent.registryStatus,
      tokenBindingStatus: agent.tokenBindingStatus,
      linkedToken: binding ? this.presentBinding(binding) : null,
      createdAt: agent.createdAt,
      updatedAt: agent.updatedAt,
    };
  }

  private async enqueueBuybackBurn(
    job: AcpJobEntity,
    offering: AcpOfferingEntity,
  ) {
    const amountUsdc = Number(job.quote?.burnOrBuybackAmountUsdc || 0);
    if (amountUsdc <= 0) return;
    const binding = await this.getLinkedBinding(offering.agentPublicId);
    const pool = binding?.dbcPoolAddress
      ? null
      : await this.poolRepository
          .createQueryBuilder('pool')
          .leftJoinAndSelect('pool.dammPool', 'dammPool')
          .where('pool.tokenMint = :tokenMint', {
            tokenMint: offering.linkedTokenMint,
          })
          .getOne();
    const dammPool = pool?.dammPool as DammPoolEntity | undefined;

    const existing = await this.buybackBurnRepository.findOne({
      where: { jobPublicId: job.publicId },
    });
    if (existing) return;

    const buyback = await this.buybackBurnRepository.save({
      publicId: `acp_buyback_${randomUUID()}`,
      jobPublicId: job.publicId,
      agentPublicId: offering.agentPublicId,
      providerAgentAsset: job.providerAgentAsset,
      linkedTokenMint: job.linkedTokenMint,
      linkedTokenSymbol: job.linkedTokenSymbol,
      amountUsdc: amountUsdc.toFixed(6),
      status: AcpBuybackBurnStatus.PENDING,
      swapTxHash: null,
      burnTxHash: null,
      errorMessage: null,
      metadata: {
        settlementAsset: 'USDC',
        policy: job.quote?.feePolicy,
        agentTokenBindingPda: binding?.agentTokenBindingPda,
        dbcPoolAddress: binding?.dbcPoolAddress || pool?.poolAddress,
        dammPoolAddress: binding?.dammPoolAddress || dammPool?.dammPoolAddress,
        note: 'USDC buyback allocation queued. Worker must swap via Meteora route and burn linked token.',
      },
    });
    await this.recordJobEvent({
      jobPublicId: job.publicId,
      eventType: 'BUYBACK_BURN_QUEUED',
      nextStatus: job.status,
      metadata: {
        buybackId: buyback.publicId,
        amountUsdc,
        linkedTokenMint: job.linkedTokenMint,
        policy: job.quote?.feePolicy,
      },
    });
  }

  private presentBinding(binding: AcpAgentTokenBindingEntity) {
    return {
      id: binding.publicId,
      agentId: binding.agentPublicId,
      agentAsset: binding.agentAsset,
      tokenMint: binding.tokenMint,
      tokenSymbol: binding.tokenSymbol,
      dbcPoolAddress: binding.dbcPoolAddress,
      dammPoolAddress: binding.dammPoolAddress,
      creatorWallet: binding.creatorWallet,
      agentTokenBindingPda: binding.agentTokenBindingPda,
      bindingMode: binding.bindingMode,
      linkIntentTransaction: binding.linkIntentTransaction,
      linkIntentTxHash: binding.linkIntentTxHash,
      status: binding.status,
      verification: binding.verification || {},
      createdAt: binding.createdAt,
      updatedAt: binding.updatedAt,
    };
  }

  private presentBuybackBurn(buyback: AcpBuybackBurnEntity) {
    return {
      id: buyback.publicId,
      jobId: buyback.jobPublicId,
      agentId: buyback.agentPublicId,
      providerAgentAsset: buyback.providerAgentAsset,
      linkedTokenMint: buyback.linkedTokenMint,
      linkedTokenSymbol: buyback.linkedTokenSymbol,
      amountUsdc: Number(buyback.amountUsdc),
      status: buyback.status,
      swapTxHash: buyback.swapTxHash,
      burnTxHash: buyback.burnTxHash,
      errorMessage: buyback.errorMessage,
      metadata: buyback.metadata || {},
      createdAt: buyback.createdAt,
      updatedAt: buyback.updatedAt,
    };
  }

  private presentProviderProfile(profile: AcpProviderProfileEntity) {
    return {
      id: profile.publicId,
      ownerUserId: profile.ownerUserId,
      agentId: profile.agentPublicId,
      metaplexAgentAsset: profile.metaplexAgentAsset,
      metaplexAgentRegistryId: profile.metaplexAgentRegistryId,
      linkedTokenMint: profile.linkedTokenMint,
      tokenSymbol: profile.tokenSymbol,
      tokenName: profile.tokenName,
      tokenImage: profile.tokenImage,
      creatorWallet: profile.creatorWallet,
      status: profile.status,
      services: profile.services || [],
      activatedAt: profile.activatedAt,
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
    };
  }

  private presentOffering(offering: AcpOfferingEntity) {
    return {
      id: offering.publicId,
      agentId: offering.agentPublicId,
      providerProfileId: offering.providerProfileId,
      providerUserId: offering.providerUserId,
      providerName: offering.providerName,
      providerAgentAsset: offering.providerAgentAsset,
      linkedTokenMint: offering.linkedTokenMint,
      linkedTokenSymbol: offering.linkedTokenSymbol,
      title: offering.title,
      shortTitle: offering.shortTitle,
      description: offering.description,
      priceUsdc: Number(offering.priceUsdc),
      category: offering.category,
      tags: offering.tags || [],
      runtimeSeconds: offering.runtimeSeconds,
      handlerVersionId: offering.handlerVersionId,
      handlerArtifactUri: offering.handlerArtifactUri,
      handlerArtifactHash: offering.handlerArtifactHash,
      inputSchema: offering.inputSchema,
      outputPreview: offering.outputPreview,
      status: offering.status,
      evaluatorPolicy: offering.evaluatorPolicy,
      createdAt: offering.createdAt,
      updatedAt: offering.updatedAt,
    };
  }

  private presentJob(job: AcpJobEntity) {
    return {
      id: job.publicId,
      offeringId: job.offeringPublicId,
      buyerUserId: job.buyerUserId,
      buyerWallet: job.buyerWallet,
      idempotencyKey: job.idempotencyKey,
      providerUserId: job.providerUserId,
      providerProfileId: job.providerProfileId,
      providerAgentAsset: job.providerAgentAsset,
      linkedTokenMint: job.linkedTokenMint,
      linkedTokenSymbol: job.linkedTokenSymbol,
      deadlineUnix: job.deadlineUnix,
      input: job.input || {},
      status: job.status,
      quote: job.quote,
      escrow: job.escrow,
      run: job.run,
      evaluation: job.evaluation,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    };
  }

  private presentJobEvent(event: AcpJobEventEntity) {
    return {
      id: event.publicId,
      jobId: event.jobPublicId,
      eventType: event.eventType,
      actorUserId: event.actorUserId,
      actorWallet: event.actorWallet,
      previousStatus: event.previousStatus,
      nextStatus: event.nextStatus,
      txHash: event.txHash,
      metadata: event.metadata || {},
      createdAt: event.createdAt,
    };
  }

  private presentFeePolicy(policy: ResolvedAcpFeePolicy) {
    this.assertFeePolicy(policy);
    return {
      id: policy.id,
      policyKey: policy.policyKey,
      version: policy.version,
      source: policy.source,
      network: policy.network,
      providerBps: policy.providerBps,
      platformBps: policy.platformBps,
      burnOrBuybackBps: policy.burnOrBuybackBps,
      evaluatorBps: policy.evaluatorBps,
      effectiveFrom: policy.effectiveFrom,
      effectiveUntil: policy.effectiveUntil,
    };
  }

  private presentEvaluation(evaluation: AcpEvaluationEntity) {
    return {
      id: evaluation.publicId,
      jobId: evaluation.jobPublicId,
      evaluatorUserId: evaluation.evaluatorUserId,
      evaluatorWallet: evaluation.evaluatorWallet,
      decision: evaluation.decision,
      score: evaluation.score,
      reason: evaluation.reason,
      deliverableHash: evaluation.deliverableHash,
      submitTxHash: evaluation.submitTxHash,
      metadata: evaluation.metadata || {},
      createdAt: evaluation.createdAt,
    };
  }

  private presentSettlement(settlement: AcpSettlementEntity) {
    return {
      id: settlement.publicId,
      jobId: settlement.jobPublicId,
      settlementType: settlement.settlementType,
      status: settlement.status,
      totalUsdc: Number(settlement.totalUsdc),
      providerAmountUsdc: Number(settlement.providerAmountUsdc),
      platformAmountUsdc: Number(settlement.platformAmountUsdc),
      buybackAmountUsdc: Number(settlement.buybackAmountUsdc),
      evaluatorAmountUsdc: Number(settlement.evaluatorAmountUsdc),
      txHash: settlement.txHash,
      feePolicy: settlement.feePolicy || {},
      metadata: settlement.metadata || {},
      createdAt: settlement.createdAt,
      updatedAt: settlement.updatedAt,
    };
  }

  private mockAgentIdentity(slug: string) {
    const asset = Keypair.generate().publicKey.toBase58();
    const identity = Keypair.generate().publicKey.toBase58();
    const wallet = Keypair.generate().publicKey.toBase58();
    this.logger.warn(
      `[ACP] Using mock agent identity for ${slug}; set ACP_DEV_MOCK_CHAIN=false and wallet env for devnet mint.`,
    );
    return {
      agentAsset: asset,
      agentIdentityPda: identity,
      agentWalletPda: wallet,
      registryStatus: 'PENDING' as const,
    };
  }

  private hashJson(value: unknown): string {
    return createHash('sha256')
      .update(JSON.stringify(value ?? {}))
      .digest('hex');
  }

  private createExecutionGrantToken(payload: {
    jobId: string;
    runId: string;
    offeringId: string;
    providerAgentAsset: string;
    linkedTokenMint: string;
    artifactHash: string;
    priceSnapshotHash: string;
    expiresAt: string;
  }) {
    const secret = process.env.ACP_EXECUTION_GRANT_SECRET;
    const encodedPayload = Buffer.from(JSON.stringify(payload)).toString(
      'base64url',
    );
    if (!secret) {
      return createHash('sha256').update(encodedPayload).digest('hex');
    }
    const signature = createHmac('sha256', secret)
      .update(encodedPayload)
      .digest('base64url');
    return `v1.${encodedPayload}.${signature}`;
  }
}
