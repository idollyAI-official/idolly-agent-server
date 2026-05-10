import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  AcpAgentProfileEntity,
  AcpAgentTokenBindingStatus,
} from '@src/common/db/entities/acp.agent-profile.entity';
import { AcpAgentTokenBindingEntity } from '@src/common/db/entities/acp.agent-token-binding.entity';
import {
  AcpJobEntity,
  AcpJobStatus,
} from '@src/common/db/entities/acp.job.entity';
import {
  AcpOfferingEntity,
  AcpOfferingStatus,
} from '@src/common/db/entities/acp.offering.entity';
import {
  AcpProviderProfileEntity,
  AcpProviderProfileStatus,
} from '@src/common/db/entities/acp.provider-profile.entity';
import { AcpService } from './acp.service';

jest.mock('@src/common/db/entities/user.entity', () => ({
  UserEntity: class UserEntity {},
}));
jest.mock('@src/common/db/entities/x.connect.entity', () => ({
  XConnectionEntity: class XConnectionEntity {},
  XConnectionStatus: {
    PENDING: 'PENDING',
    VERIFIED: 'VERIFIED',
    EXPIRED: 'EXPIRED',
    REVOKED: 'REVOKED',
  },
}));
jest.mock('@src/modules/wallet/services/wallet.service', () => ({
  WalletService: class WalletService {},
}));

type MockRepository = {
  findOne: jest.Mock;
  find: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
  createQueryBuilder: jest.Mock;
};

const now = new Date('2026-05-09T00:00:00.000Z');

function mockRepository(): MockRepository {
  const queryBuilder = {
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    getOne: jest.fn().mockResolvedValue(null),
  };

  return {
    findOne: jest.fn(),
    find: jest.fn(),
    save: jest.fn(async (entity) => ({
      id: entity.id ?? 1,
      createdAt: entity.createdAt ?? now,
      updatedAt: entity.updatedAt ?? now,
      ...entity,
    })),
    update: jest.fn(async () => ({ affected: 1 })),
    createQueryBuilder: jest.fn(() => queryBuilder),
  };
}

function makeAgent(overrides: Partial<AcpAgentProfileEntity> = {}) {
  return {
    id: 1,
    publicId: 'acp_agent_1',
    ownerUserId: 101,
    name: 'IVY Agent',
    slug: 'ivy-agent',
    bio: null,
    imageUrl: null,
    services: ['agent-commerce'],
    agentAsset: 'AgentAsset111111111111111111111111111111111111',
    agentIdentityPda: 'AgentIdentity1111111111111111111111111111111',
    agentWalletPda: 'AgentWallet111111111111111111111111111111111',
    registryStatus: 'REGISTERED',
    tokenBindingStatus: AcpAgentTokenBindingStatus.TOKEN_UNLINKED,
    registryReceipt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  } as AcpAgentProfileEntity;
}

function makeBinding(overrides: Partial<AcpAgentTokenBindingEntity> = {}) {
  return {
    id: 1,
    publicId: 'acp_binding_1',
    agentPublicId: 'acp_agent_1',
    agentAsset: 'AgentAsset111111111111111111111111111111111111',
    tokenMint: 'TokenMint1111111111111111111111111111111111111',
    tokenSymbol: 'IVY',
    dbcPoolAddress: 'DbcPool1111111111111111111111111111111111111',
    dammPoolAddress: null,
    creatorWallet: 'CreatorWallet1111111111111111111111111111111',
    agentTokenBindingPda: 'BindingPda111111111111111111111111111111111',
    bindingMode: 'idolly-agent-token-binding',
    linkIntentTransaction: null,
    linkIntentTxHash: 'link_tx',
    status: AcpAgentTokenBindingStatus.LINKED,
    verification: { tokenMintMatches: true, requesterOwnsPool: true },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  } as AcpAgentTokenBindingEntity;
}

function makeOffering(overrides: Partial<AcpOfferingEntity> = {}) {
  return {
    id: 1,
    publicId: 'acp_offering_1',
    agentPublicId: 'acp_agent_1',
    providerProfileId: null,
    providerUserId: 101,
    providerName: 'IVY Agent',
    providerAgentAsset: 'AgentAsset111111111111111111111111111111111111',
    linkedTokenMint: 'TokenMint1111111111111111111111111111111111111',
    linkedTokenSymbol: 'IVY',
    title: 'Daily Token Summary',
    shortTitle: 'Daily Summary',
    description: 'Summarize token activity.',
    priceUsdc: '10.000000',
    category: 'analytics',
    tags: ['analytics'],
    runtimeSeconds: 120,
    handlerVersionId: null,
    handlerArtifactUri: null,
    handlerArtifactHash: null,
    inputSchema: null,
    outputPreview: null,
    status: AcpOfferingStatus.PUBLIC,
    evaluatorPolicy: 'BUYER',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  } as AcpOfferingEntity;
}

function makeJob(overrides: Partial<AcpJobEntity> = {}) {
  return {
    id: 1,
    publicId: 'acp_job_1',
    offeringPublicId: 'acp_offering_1',
    buyerUserId: 202,
    buyerWallet: 'BuyerWallet111111111111111111111111111111111',
    idempotencyKey: null,
    providerUserId: 101,
    providerProfileId: null,
    providerAgentAsset: 'AgentAsset111111111111111111111111111111111111',
    linkedTokenMint: 'TokenMint1111111111111111111111111111111111111',
    linkedTokenSymbol: 'IVY',
    deadlineUnix: null,
    input: { prompt: 'run' },
    status: AcpJobStatus.PENDING,
    quote: { totalUsdc: 10 },
    escrow: null,
    run: null,
    evaluation: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  } as AcpJobEntity;
}

function makeProviderProfile(
  overrides: Partial<AcpProviderProfileEntity> = {},
) {
  return {
    id: 1,
    publicId: 'acp_provider_1',
    ownerUserId: 101,
    agentPublicId: 'acp_agent_1',
    metaplexAgentAsset: 'AgentAsset111111111111111111111111111111111111',
    metaplexAgentRegistryId:
      'AgentIdentity1111111111111111111111111111111',
    linkedTokenMint: 'TokenMint1111111111111111111111111111111111111',
    tokenSymbol: 'IVY',
    tokenName: 'IVY',
    tokenImage: 'https://idolly.ai/ivy.png',
    creatorWallet: 'CreatorWallet1111111111111111111111111111111',
    status: AcpProviderProfileStatus.ACTIVATED,
    services: ['agent-commerce', 'meteora-dbc', 'metaplex-agent'],
    activatedAt: now,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  } as AcpProviderProfileEntity;
}

function makePool(overrides: Record<string, any> = {}) {
  return {
    id: 1,
    poolAddress: 'DbcPool1111111111111111111111111111111111111',
    tokenMint: 'TokenMint1111111111111111111111111111111111111',
    tokenName: 'IVY',
    tokenSymbol: 'IVY',
    tokenDescription: 'IVY launched through Meteora DBC.',
    tokenImage: 'https://idolly.ai/ivy.png',
    twitter: '@ivy',
    creatorAddress: 'CreatorWallet1111111111111111111111111111111',
    creatorUserId: 101,
    nftAddress: 'AgentAsset111111111111111111111111111111111111',
    agentWalletPda: 'AgentWallet111111111111111111111111111111111',
    dammPool: {
      dammPoolAddress: 'DammPool11111111111111111111111111111111111',
    },
    ...overrides,
  };
}

function mockPoolLookup(repo: MockRepository, pool: Record<string, any> | null) {
  const queryBuilder = {
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getOne: jest.fn().mockResolvedValue(pool),
  };
  repo.createQueryBuilder.mockReturnValue(queryBuilder);
  return queryBuilder;
}

describe('AcpService token binding gates', () => {
  const originalMock = process.env.ACP_AGENT_RUN_MOCK;
  const originalMemo = process.env.ACP_ALLOW_MEMO_TOKEN_BINDING;
  const originalSkipTxReceipt =
    process.env.ACP_SKIP_TX_RECEIPT_VERIFICATION;
  const originalSkipEscrowAccount =
    process.env.ACP_SKIP_ESCROW_ACCOUNT_VERIFICATION;
  let service: AcpService;
  let repos: Record<string, MockRepository>;
  let walletService: Record<string, jest.Mock>;
  let acpAgentHttpClient: Record<string, jest.Mock>;

  beforeEach(() => {
    repos = {
      pool: mockRepository(),
      xConnection: mockRepository(),
      agent: mockRepository(),
      providerProfile: mockRepository(),
      binding: mockRepository(),
      offering: mockRepository(),
      job: mockRepository(),
      jobEvent: mockRepository(),
      feePolicy: mockRepository(),
      evaluation: mockRepository(),
      settlement: mockRepository(),
      handlerVersion: mockRepository(),
      executionDelegation: mockRepository(),
      registryReceipt: mockRepository(),
      buybackBurn: mockRepository(),
      chainReceipt: mockRepository(),
      reputationEvent: mockRepository(),
      reputationSnapshot: mockRepository(),
    };
    walletService = {
      createAcpAgentTokenLinkTr: jest.fn(),
      createAcpEscrowCreateJobTr: jest.fn(),
      createAcpEscrowFundJobTr: jest.fn(),
      createAcpEscrowSubmitResultTr: jest.fn(),
      createAcpEscrowApproveJobTr: jest.fn(),
    };
    acpAgentHttpClient = {
      runHandler: jest.fn(),
    };

    service = new AcpService(
      walletService as any,
      acpAgentHttpClient as any,
      repos.pool as any,
      repos.xConnection as any,
      repos.agent as any,
      repos.providerProfile as any,
      repos.binding as any,
      repos.offering as any,
      repos.job as any,
      repos.jobEvent as any,
      repos.feePolicy as any,
      repos.evaluation as any,
      repos.settlement as any,
      repos.handlerVersion as any,
      repos.executionDelegation as any,
      repos.registryReceipt as any,
      repos.buybackBurn as any,
      repos.chainReceipt as any,
      repos.reputationEvent as any,
      repos.reputationSnapshot as any,
    );
  });

  afterEach(() => {
    if (originalMock === undefined) {
      delete process.env.ACP_AGENT_RUN_MOCK;
    } else {
      process.env.ACP_AGENT_RUN_MOCK = originalMock;
    }
    if (originalMemo === undefined) {
      delete process.env.ACP_ALLOW_MEMO_TOKEN_BINDING;
    } else {
      process.env.ACP_ALLOW_MEMO_TOKEN_BINDING = originalMemo;
    }
    if (originalSkipTxReceipt === undefined) {
      delete process.env.ACP_SKIP_TX_RECEIPT_VERIFICATION;
    } else {
      process.env.ACP_SKIP_TX_RECEIPT_VERIFICATION = originalSkipTxReceipt;
    }
    if (originalSkipEscrowAccount === undefined) {
      delete process.env.ACP_SKIP_ESCROW_ACCOUNT_VERIFICATION;
    } else {
      process.env.ACP_SKIP_ESCROW_ACCOUNT_VERIFICATION =
        originalSkipEscrowAccount;
    }
    jest.clearAllMocks();
  });

  it('allows draft offerings before an agent has linked a DBC token', async () => {
    repos.agent.findOne.mockResolvedValue(makeAgent());
    repos.binding.findOne.mockResolvedValue(null);

    const result = await service.createOffering(
      {
        agentId: 'acp_agent_1',
        title: 'Draft utility',
        description: 'Prepare a handler before token link is confirmed.',
        priceUsdc: 10,
        status: 'DRAFT',
      },
      { id: 101 } as any,
    );

    expect(result.status).toBe(AcpOfferingStatus.DRAFT);
    expect(result.linkedTokenMint).toBeNull();
    expect(repos.offering.save).toHaveBeenCalledWith(
      expect.objectContaining({
        status: AcpOfferingStatus.DRAFT,
        linkedTokenMint: null,
        linkedTokenSymbol: null,
      }),
    );
  });

  it('blocks public offerings until the DBC token link is confirmed', async () => {
    repos.agent.findOne.mockResolvedValue(makeAgent());
    repos.binding.findOne.mockResolvedValue(null);

    await expect(
      service.createOffering(
        {
          agentId: 'acp_agent_1',
          title: 'Public utility',
          description: 'This should require a token link.',
          priceUsdc: 10,
          status: 'PUBLIC',
        },
        { id: 101 } as any,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(repos.offering.save).not.toHaveBeenCalled();
  });

  it('requires a canonical AgentTokenBinding PDA for public offerings', async () => {
    delete process.env.ACP_ALLOW_MEMO_TOKEN_BINDING;
    repos.agent.findOne.mockResolvedValue(makeAgent());
    repos.binding.findOne.mockResolvedValue(
      makeBinding({ agentTokenBindingPda: null }),
    );

    await expect(
      service.createOffering(
        {
          agentId: 'acp_agent_1',
          title: 'Public utility',
          description: 'This should require the on-chain binding PDA.',
          priceUsdc: 10,
          status: 'PUBLIC',
        },
        { id: 101 } as any,
      ),
    ).rejects.toThrow('canonical AgentTokenBinding PDA');
    expect(repos.offering.save).not.toHaveBeenCalled();
  });

  it('stamps the linked DBC token when a draft offering is published', async () => {
    process.env.ACP_AGENT_RUN_MOCK = 'true';
    const draftOffering = makeOffering({
      linkedTokenMint: null,
      linkedTokenSymbol: null,
      status: AcpOfferingStatus.DRAFT,
    });
    const publishedOffering = makeOffering({
      status: AcpOfferingStatus.PUBLIC,
    });
    repos.offering.findOne
      .mockResolvedValueOnce(draftOffering)
      .mockResolvedValueOnce(publishedOffering);
    repos.binding.findOne.mockResolvedValue(makeBinding());

    await service.updateOffering('acp_offering_1', { status: 'PUBLIC' }, {
      id: 101,
    } as any);

    expect(repos.offering.update).toHaveBeenCalledWith(
      draftOffering.id,
      expect.objectContaining({
        status: AcpOfferingStatus.PUBLIC,
        linkedTokenMint: 'TokenMint1111111111111111111111111111111111111',
        linkedTokenSymbol: 'IVY',
      }),
    );
  });

  it('blocks job creation if the provider token binding is missing', async () => {
    process.env.ACP_AGENT_RUN_MOCK = 'true';
    repos.offering.findOne.mockResolvedValue(makeOffering());
    repos.binding.findOne.mockResolvedValue(null);

    await expect(
      service.createJob(
        {
          offeringId: 'acp_offering_1',
          buyerWallet: 'BuyerWallet111111111111111111111111111111111',
        },
        { id: 202 } as any,
      ),
    ).rejects.toThrow('confirmed linked token before jobs can run');
    expect(repos.job.save).not.toHaveBeenCalled();
  });

  it('blocks escrow creation if the job provider token binding is missing', async () => {
    repos.job.findOne.mockResolvedValue(makeJob());
    repos.offering.findOne.mockResolvedValue(makeOffering());
    repos.agent.findOne.mockResolvedValue(makeAgent());
    repos.binding.findOne.mockResolvedValue(null);

    await expect(
      service.fundJob('acp_job_1', {}, { id: 202 } as any),
    ).rejects.toThrow('escrow cannot be created');
    expect(walletService.createAcpEscrowCreateJobTr).not.toHaveBeenCalled();
    expect(walletService.createAcpEscrowFundJobTr).not.toHaveBeenCalled();
  });

  it('creates a pending token-first ACP agent and binding intent after DBC launch', async () => {
    const pool = makePool();
    repos.agent.findOne.mockResolvedValue(null);
    repos.binding.findOne
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    walletService.createAcpAgentTokenLinkTr.mockResolvedValue({
      success: true,
      bindingMode: 'IDOLLY_AGENT_TOKEN_BINDING',
      agentTokenBindingPda: 'BindingPda111111111111111111111111111111111',
      transaction: 'serialized_link_tx',
      verification: {
        tokenMintExists: true,
        dbcPoolMatchesToken: true,
        requesterMatchesCreatorWallet: true,
      },
    });

    const result = await service.ensureTokenFirstAgentForPool({
      pool: pool as any,
      poolAddress: pool.poolAddress,
      tokenMint: pool.tokenMint,
      user: { id: 101 } as any,
      registryReceipt: {
        agentAsset: pool.nftAddress,
        agentIdentityPda: 'AgentIdentity1111111111111111111111111111111',
        agentWalletPda: pool.agentWalletPda,
        registryStatus: 'REGISTERED',
      },
    });

    expect(result.created).toBe(true);
    expect(walletService.createAcpAgentTokenLinkTr).toHaveBeenCalledWith(
      expect.objectContaining({
        agentAsset: pool.nftAddress,
        agentWalletPda: pool.agentWalletPda,
        tokenMint: pool.tokenMint,
        tokenSymbol: pool.tokenSymbol,
        dbcPoolAddress: pool.poolAddress,
        dammPoolAddress: pool.dammPool.dammPoolAddress,
        creatorWallet: pool.creatorAddress,
        requesterWallet: pool.creatorAddress,
      }),
    );
    expect(repos.agent.save).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerUserId: 101,
        name: pool.tokenName,
        slug: 'ivy-tokenm',
        services: ['agent-commerce', 'meteora-dbc', 'token-linked'],
        tokenBindingStatus: AcpAgentTokenBindingStatus.PENDING_LINK,
        registryReceipt: expect.objectContaining({
          source: 'meteora-dbc-token-first',
          tokenMint: pool.tokenMint,
          dbcPoolAddress: pool.poolAddress,
        }),
      }),
    );
    expect(repos.binding.save).toHaveBeenCalledWith(
      expect.objectContaining({
        agentAsset: pool.nftAddress,
        tokenMint: pool.tokenMint,
        tokenSymbol: pool.tokenSymbol,
        dbcPoolAddress: pool.poolAddress,
        agentTokenBindingPda: 'BindingPda111111111111111111111111111111111',
        status: AcpAgentTokenBindingStatus.PENDING_LINK,
        verification: expect.objectContaining({
          sourcePoolLaunch: true,
          tokenMintExists: true,
          dbcPoolMatchesToken: true,
          requesterMatchesCreatorWallet: true,
        }),
      }),
    );
  });

  it('reuses an existing token-first binding instead of creating another one', async () => {
    const existingBinding = makeBinding();
    repos.binding.findOne
      .mockResolvedValueOnce(existingBinding)
      .mockResolvedValueOnce(existingBinding);
    repos.agent.findOne.mockResolvedValue(
      makeAgent({ tokenBindingStatus: AcpAgentTokenBindingStatus.LINKED }),
    );

    const result = await service.ensureTokenFirstAgentForPool({
      pool: makePool() as any,
      poolAddress: 'DbcPool1111111111111111111111111111111111111',
      tokenMint: existingBinding.tokenMint,
      user: { id: 101 } as any,
      registryReceipt: {
        agentAsset: existingBinding.agentAsset,
        agentIdentityPda: 'AgentIdentity1111111111111111111111111111111',
        agentWalletPda: 'AgentWallet111111111111111111111111111111111',
      },
    });

    expect(result.created).toBe(false);
    expect(result.binding.id).toBe(existingBinding.publicId);
    expect(walletService.createAcpAgentTokenLinkTr).not.toHaveBeenCalled();
    expect(repos.agent.save).not.toHaveBeenCalled();
    expect(repos.binding.save).not.toHaveBeenCalled();
  });

  it('requires an agent asset and wallet before creating token-first binding', async () => {
    repos.binding.findOne.mockResolvedValue(null);

    await expect(
      service.ensureTokenFirstAgentForPool({
        pool: makePool({ nftAddress: null, agentWalletPda: null }) as any,
        poolAddress: 'DbcPool1111111111111111111111111111111111111',
        tokenMint: 'TokenMint1111111111111111111111111111111111111',
        user: { id: 101 } as any,
        registryReceipt: {},
      }),
    ).rejects.toThrow('Agent registry receipt must include');
    expect(walletService.createAcpAgentTokenLinkTr).not.toHaveBeenCalled();
  });

  it('activates jobs for a DBC-created Metaplex Agent without minting or linking another agent', async () => {
    const pool = makePool();
    mockPoolLookup(repos.pool, pool);
    repos.agent.findOne.mockResolvedValue(null);
    repos.providerProfile.findOne.mockResolvedValue(null);

    const result = await service.activateProviderProfile(
      { tokenMint: pool.tokenMint, ownerWallet: pool.creatorAddress },
      { id: 101 } as any,
    );

    expect(result.status).toBe(AcpProviderProfileStatus.ACTIVATED);
    expect(result.linkedTokenMint).toBe(pool.tokenMint);
    expect(result.metaplexAgentAsset).toBe(pool.nftAddress);
    expect(walletService.createAcpAgentTokenLinkTr).not.toHaveBeenCalled();
    expect(repos.providerProfile.save).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerUserId: 101,
        agentPublicId: expect.stringMatching(/^acp_agent_/),
        metaplexAgentAsset: pool.nftAddress,
        linkedTokenMint: pool.tokenMint,
        tokenSymbol: pool.tokenSymbol,
        status: AcpProviderProfileStatus.ACTIVATED,
      }),
    );
  });

  it('reuses an existing provider profile when activation is repeated', async () => {
    const pool = makePool();
    const existingAgent = makeAgent();
    const existingProfile = makeProviderProfile();
    mockPoolLookup(repos.pool, pool);
    repos.agent.findOne.mockResolvedValue(existingAgent);
    repos.providerProfile.findOne.mockResolvedValue(existingProfile);

    const result = await service.activateProviderProfile(
      { tokenMint: pool.tokenMint },
      { id: 101 } as any,
    );

    expect(result.id).toBe(existingProfile.publicId);
    expect(repos.providerProfile.save).toHaveBeenCalledWith(
      expect.objectContaining({
        publicId: existingProfile.publicId,
        status: AcpProviderProfileStatus.ACTIVATED,
      }),
    );
    expect(walletService.createAcpAgentTokenLinkTr).not.toHaveBeenCalled();
  });

  it('publishes a public offering from an activated provider profile without a LINKED token binding', async () => {
    process.env.ACP_AGENT_RUN_MOCK = 'true';
    const providerProfile = makeProviderProfile();
    repos.providerProfile.findOne.mockResolvedValue(providerProfile);
    repos.agent.findOne.mockResolvedValue(makeAgent());
    repos.binding.findOne.mockResolvedValue(null);

    const result = await service.createOffering(
      {
        providerProfileId: providerProfile.publicId,
        title: 'Provider profile utility',
        description: 'Publish through activated Agent Commerce.',
        priceUsdc: 10,
        status: 'PUBLIC',
      },
      { id: 101 } as any,
    );

    expect(result.providerProfileId).toBe(providerProfile.publicId);
    expect(result.linkedTokenMint).toBe(providerProfile.linkedTokenMint);
    expect(repos.offering.save).toHaveBeenCalledWith(
      expect.objectContaining({
        providerProfileId: providerProfile.publicId,
        providerAgentAsset: providerProfile.metaplexAgentAsset,
        linkedTokenMint: providerProfile.linkedTokenMint,
        linkedTokenSymbol: providerProfile.tokenSymbol,
      }),
    );
  });

  it('creates jobs from provider-profile offerings without requiring a LINKED token binding', async () => {
    process.env.ACP_AGENT_RUN_MOCK = 'true';
    const providerProfile = makeProviderProfile();
    repos.offering.findOne.mockResolvedValue(
      makeOffering({ providerProfileId: providerProfile.publicId }),
    );
    repos.providerProfile.findOne.mockResolvedValue(providerProfile);
    repos.binding.findOne.mockResolvedValue(null);

    const result = await service.createJob(
      {
        offeringId: 'acp_offering_1',
        buyerWallet: 'BuyerWallet111111111111111111111111111111111',
      },
      { id: 202 } as any,
    );

    expect(result.providerProfileId).toBe(providerProfile.publicId);
    expect(repos.job.save).toHaveBeenCalledWith(
      expect.objectContaining({
        providerProfileId: providerProfile.publicId,
        providerAgentAsset: providerProfile.metaplexAgentAsset,
        linkedTokenMint: providerProfile.linkedTokenMint,
      }),
    );
  });

  it('blocks providers from running their own public offerings', async () => {
    process.env.ACP_AGENT_RUN_MOCK = 'true';
    const providerProfile = makeProviderProfile();
    repos.offering.findOne.mockResolvedValue(
      makeOffering({ providerProfileId: providerProfile.publicId }),
    );
    repos.providerProfile.findOne.mockResolvedValue(providerProfile);
    repos.binding.findOne.mockResolvedValue(null);

    await expect(
      service.createJob(
        {
          offeringId: 'acp_offering_1',
          buyerWallet: 'BuyerWallet111111111111111111111111111111111',
        },
        { id: providerProfile.ownerUserId } as any,
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(repos.job.save).not.toHaveBeenCalled();
  });

  it('blocks provider owner wallets from running their own public offerings', async () => {
    process.env.ACP_AGENT_RUN_MOCK = 'true';
    const providerProfile = makeProviderProfile();
    repos.offering.findOne.mockResolvedValue(
      makeOffering({ providerProfileId: providerProfile.publicId }),
    );
    repos.providerProfile.findOne.mockResolvedValue(providerProfile);
    repos.binding.findOne.mockResolvedValue(null);

    await expect(
      service.createJob(
        {
          offeringId: 'acp_offering_1',
          buyerWallet: providerProfile.creatorWallet.toLowerCase(),
        },
        { id: 202 } as any,
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(repos.job.save).not.toHaveBeenCalled();
  });

  it('queues provider-profile buyback burn with DBC pool metadata without a LINKED binding', async () => {
    process.env.ACP_SKIP_TX_RECEIPT_VERIFICATION = 'true';
    process.env.ACP_SKIP_ESCROW_ACCOUNT_VERIFICATION = 'true';
    const pool = makePool();
    const providerProfile = makeProviderProfile();
    const offering = makeOffering({
      providerProfileId: providerProfile.publicId,
    });
    const job = makeJob({
      status: AcpJobStatus.APPROVED,
      providerProfileId: providerProfile.publicId,
      quote: {
        totalUsdc: 3,
        providerAmountUsdc: 2.4,
        platformAmountUsdc: 0.3,
        burnOrBuybackAmountUsdc: 0.3,
        evaluatorAmountUsdc: 0,
        feePolicy: {
          providerBps: 8000,
          platformBps: 1000,
          burnOrBuybackBps: 1000,
          evaluatorBps: 0,
        },
      },
      run: {
        submitTxHash: 'submit_tx',
        deliverableHash: 'deliverable_hash',
      },
      evaluation: {
        decision: 'APPROVED',
        evaluatorWallet: 'BuyerWallet111111111111111111111111111111111',
        evaluatedAt: now.toISOString(),
      },
    });

    repos.job.findOne.mockResolvedValue(job);
    repos.offering.findOne.mockResolvedValue(offering);
    repos.agent.findOne.mockResolvedValue(makeAgent());
    repos.binding.findOne.mockResolvedValue(null);
    repos.buybackBurn.findOne.mockResolvedValue(null);
    mockPoolLookup(repos.pool, pool);
    walletService.createAcpEscrowApproveJobTr.mockResolvedValue({
      transaction: 'release_tx',
    });

    await service.releaseJob(
      'acp_job_1',
      {
        txHash: 'release_tx_hash',
        evaluatorWallet: 'BuyerWallet111111111111111111111111111111111',
      },
      { id: 202 } as any,
    );

    expect(repos.buybackBurn.save).toHaveBeenCalledWith(
      expect.objectContaining({
        jobPublicId: job.publicId,
        amountUsdc: '0.300000',
        metadata: expect.objectContaining({
          dbcPoolAddress: pool.poolAddress,
          dammPoolAddress: pool.dammPool.dammPoolAddress,
        }),
      }),
    );
  });

  it('prepares escrow for provider-profile jobs without a LINKED token binding', async () => {
    const providerProfile = makeProviderProfile();
    repos.job.findOne.mockResolvedValue(
      makeJob({
        providerProfileId: providerProfile.publicId,
        quote: {
          totalUsdc: 10,
          feePolicy: {
            providerBps: 8000,
            platformBps: 1000,
            burnOrBuybackBps: 1000,
            evaluatorBps: 0,
          },
        },
      }),
    );
    repos.offering.findOne.mockResolvedValue(
      makeOffering({ providerProfileId: providerProfile.publicId }),
    );
    repos.providerProfile.findOne.mockResolvedValue(providerProfile);
    repos.agent.findOne.mockResolvedValue(makeAgent());
    repos.binding.findOne.mockResolvedValue(null);
    walletService.createAcpEscrowCreateJobTr.mockResolvedValue({
      jobEscrowPda: 'EscrowPda111111111111111111111111111111111',
      transaction: 'create_job_tx',
      accounts: { deadlineUnix: '0' },
    });

    const result = await service.fundJob('acp_job_1', {}, { id: 202 } as any);

    expect(result.escrow.createJob.transaction).toBe('create_job_tx');
    expect(walletService.createAcpEscrowCreateJobTr).toHaveBeenCalledWith(
      expect.objectContaining({
        agentAsset: providerProfile.metaplexAgentAsset,
        linkedTokenMint: providerProfile.linkedTokenMint,
        agentTokenBindingPda: undefined,
      }),
    );
  });

  it('creates a pending binding intent when linking an owned DBC token to a standalone agent', async () => {
    const pool = makePool();
    repos.agent.findOne.mockResolvedValue(makeAgent());
    repos.binding.findOne
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    mockPoolLookup(repos.pool, pool);
    walletService.createAcpAgentTokenLinkTr.mockResolvedValue({
      success: true,
      bindingMode: 'IDOLLY_AGENT_TOKEN_BINDING',
      agentTokenBindingPda: 'BindingPda111111111111111111111111111111111',
      transaction: 'serialized_link_tx',
      verification: {
        tokenMintExists: true,
        dbcPoolMatchesToken: true,
        requesterMatchesCreatorWallet: true,
      },
    });

    const result = await service.linkToken(
      'acp_agent_1',
      {
        tokenMint: pool.tokenMint,
        dbcPoolAddress: pool.poolAddress,
        requesterWallet: pool.creatorAddress,
      },
      { id: 101 } as any,
    );

    expect(result.status).toBe(AcpAgentTokenBindingStatus.PENDING_LINK);
    expect(walletService.createAcpAgentTokenLinkTr).toHaveBeenCalledWith(
      expect.objectContaining({
        agentAsset: 'AgentAsset111111111111111111111111111111111111',
        tokenMint: pool.tokenMint,
        dbcPoolAddress: pool.poolAddress,
        creatorWallet: pool.creatorAddress,
        requesterWallet: pool.creatorAddress,
      }),
    );
    expect(repos.binding.save).toHaveBeenCalledWith(
      expect.objectContaining({
        tokenMint: pool.tokenMint,
        tokenSymbol: pool.tokenSymbol,
        dbcPoolAddress: pool.poolAddress,
        status: AcpAgentTokenBindingStatus.PENDING_LINK,
        verification: expect.objectContaining({
          tokenMintExists: true,
          dbcPoolMatchesToken: true,
          requesterMatchesCreatorWallet: true,
        }),
      }),
    );
    expect(repos.agent.update).toHaveBeenCalledWith(1, {
      tokenBindingStatus: AcpAgentTokenBindingStatus.PENDING_LINK,
    });
  });

  it('refreshes a pending token link transaction before wallet signing', async () => {
    const pendingBinding = makeBinding({
      status: AcpAgentTokenBindingStatus.PENDING_LINK,
      linkIntentTransaction: 'expired_link_tx',
      linkIntentTxHash: null,
      verification: { sourcePoolLaunch: true },
    });
    repos.agent.findOne.mockResolvedValue(makeAgent());
    repos.binding.findOne.mockResolvedValue(pendingBinding);
    walletService.createAcpAgentTokenLinkTr.mockResolvedValue({
      success: true,
      bindingMode: 'IDOLLY_AGENT_TOKEN_BINDING',
      agentTokenBindingPda: 'BindingPda111111111111111111111111111111111',
      transaction: 'fresh_link_tx',
      verification: {
        tokenMintExists: true,
        dbcPoolMatchesToken: true,
        requesterMatchesCreatorWallet: true,
      },
    });

    const result = await service.refreshLinkToken(
      'acp_agent_1',
      'acp_binding_1',
      { id: 101 } as any,
    );

    expect(result.linkIntentTransaction).toBe('fresh_link_tx');
    expect(result.status).toBe(AcpAgentTokenBindingStatus.PENDING_LINK);
    expect(walletService.createAcpAgentTokenLinkTr).toHaveBeenCalledWith(
      expect.objectContaining({
        agentAsset: pendingBinding.agentAsset,
        agentIdentityPda: 'AgentIdentity1111111111111111111111111111111',
        agentWalletPda: 'AgentWallet111111111111111111111111111111111',
        tokenMint: pendingBinding.tokenMint,
        dbcPoolAddress: pendingBinding.dbcPoolAddress,
        creatorWallet: pendingBinding.creatorWallet,
        requesterWallet: pendingBinding.creatorWallet,
      }),
    );
    expect(repos.binding.save).toHaveBeenCalledWith(
      expect.objectContaining({
        linkIntentTransaction: 'fresh_link_tx',
        linkIntentTxHash: null,
        verification: expect.objectContaining({
          sourcePoolLaunch: true,
          tokenMintExists: true,
          dbcPoolMatchesToken: true,
          requesterMatchesCreatorWallet: true,
        }),
      }),
    );
  });

  it('blocks linking a DBC token owned by another user', async () => {
    repos.agent.findOne.mockResolvedValue(makeAgent());
    repos.binding.findOne.mockResolvedValue(null);
    repos.xConnection.findOne.mockResolvedValue(null);
    mockPoolLookup(repos.pool, makePool({ creatorUserId: 303 }));

    await expect(
      service.linkToken(
        'acp_agent_1',
        {
          tokenMint: 'TokenMint1111111111111111111111111111111111111',
          requesterWallet: 'OtherWallet11111111111111111111111111111111',
        },
        { id: 101 } as any,
      ),
    ).rejects.toThrow('Only the token creator or verified X owner');
    expect(walletService.createAcpAgentTokenLinkTr).not.toHaveBeenCalled();
  });

  it('blocks duplicate active token bindings before generating a link transaction', async () => {
    repos.agent.findOne.mockResolvedValue(makeAgent());
    repos.binding.findOne.mockResolvedValueOnce(makeBinding());

    await expect(
      service.linkToken(
        'acp_agent_1',
        {
          tokenMint: 'TokenMint1111111111111111111111111111111111111',
          requesterWallet: 'CreatorWallet1111111111111111111111111111111',
        },
        { id: 101 } as any,
      ),
    ).rejects.toThrow('Agent already has a linked utility token');
    expect(walletService.createAcpAgentTokenLinkTr).not.toHaveBeenCalled();
  });

  it('surfaces wallet-side DBC token verification failures', async () => {
    const pool = makePool();
    repos.agent.findOne.mockResolvedValue(makeAgent());
    repos.binding.findOne
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    mockPoolLookup(repos.pool, pool);
    walletService.createAcpAgentTokenLinkTr.mockResolvedValue({
      success: false,
      verification: {
        tokenMintExists: true,
        dbcPoolMatchesToken: false,
        requesterMatchesCreatorWallet: true,
      },
    });

    await expect(
      service.linkToken(
        'acp_agent_1',
        {
          tokenMint: pool.tokenMint,
          dbcPoolAddress: pool.poolAddress,
          requesterWallet: pool.creatorAddress,
        },
        { id: 101 } as any,
      ),
    ).rejects.toThrow('dbcPoolMatchesToken');
    expect(repos.binding.save).not.toHaveBeenCalled();
  });

  it('passes the linked idol image URL into idolly-agent run context', async () => {
    const offering = makeOffering({
      providerProfileId: 'acp_provider_1',
      title: 'Idol Image Pack',
      description: 'Create image pack.',
      category: 'creative',
      tags: ['image', 'photocard'],
      handlerVersionId: 'hvr_image',
      handlerArtifactUri: 'local://acp-handlers/hvr_image.json',
      handlerArtifactHash: 'sha256:image',
    });
    const job = makeJob({
      providerProfileId: 'acp_provider_1',
      status: AcpJobStatus.FUNDED,
      input: { jobType: 'idol_image_pack', prompt: 'make image pack' },
      escrow: { jobEscrowPda: 'EscrowPda111111111111111111111111111111111' },
    });

    repos.job.findOne.mockResolvedValue(job);
    repos.offering.findOne.mockResolvedValue(offering);
    repos.agent.findOne.mockResolvedValue(
      makeAgent({ imageUrl: 'https://cdn.example.com/ivy-face.png' }),
    );
    repos.providerProfile.findOne.mockResolvedValue(
      makeProviderProfile({ tokenImage: 'https://idolly.ai/ivy-token.png' }),
    );
    acpAgentHttpClient.runHandler.mockResolvedValue({
      status: 'SUBMITTED',
      deliverable: { type: 'json', value: { ok: true } },
      finishedAt: now.toISOString(),
    });
    walletService.createAcpEscrowSubmitResultTr.mockResolvedValue({
      transaction: 'submit_result_tx',
    });

    await service.runJob('acp_job_1', {}, { id: 202 } as any);

    expect(acpAgentHttpClient.runHandler).toHaveBeenCalledWith(
      expect.objectContaining({
        input: { jobType: 'idol_image_pack', prompt: 'make image pack' },
        context: expect.objectContaining({
          providerAgentName: 'IVY Agent',
          providerAgentImageUrl: 'https://cdn.example.com/ivy-face.png',
          idolProfileUrl: 'https://idolly.ai/ivy-token.png',
          faceReferenceUrl: 'https://idolly.ai/ivy-token.png',
          frontIdolId: 'ivy-agent',
          offeringTitle: 'Idol Image Pack',
          offeringCategory: 'creative',
          offeringTags: ['image', 'photocard'],
        }),
      }),
    );
  });
});
