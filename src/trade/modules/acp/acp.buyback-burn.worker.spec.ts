import {
  AcpBuybackBurnEntity,
  AcpBuybackBurnStatus,
} from '@src/common/db/entities/acp.buyback-burn.entity';
import { AcpBuybackBurnWorker } from './acp.buyback-burn.worker';

jest.mock('@src/modules/wallet/services/wallet.service', () => ({
  WalletService: class WalletService {},
}));

type MockRepository = {
  find: jest.Mock;
  save: jest.Mock;
};

const now = new Date('2026-05-09T00:00:00.000Z');

function makeRepository(items: AcpBuybackBurnEntity[] = []): MockRepository {
  return {
    find: jest.fn().mockResolvedValue(items),
    save: jest.fn(async (entity) => entity),
  };
}

function makePoolRepository(
  configAddress = 'DbcConfig111111111111111111111111111111111111',
) {
  return {
    findOne: jest.fn().mockResolvedValue({
      poolAddress: 'DbcPool1111111111111111111111111111111111111',
      config: { configAddress },
    }),
  };
}

function makeBuyback(
  overrides: Partial<AcpBuybackBurnEntity> = {},
): AcpBuybackBurnEntity {
  return {
    id: 1,
    publicId: 'acp_buyback_1',
    jobPublicId: 'acp_job_1',
    agentPublicId: 'acp_agent_1',
    providerAgentAsset: 'AgentAsset111111111111111111111111111111111111',
    linkedTokenMint: 'TokenMint1111111111111111111111111111111111111',
    linkedTokenSymbol: 'IVY',
    amountUsdc: '1.000000',
    status: AcpBuybackBurnStatus.PENDING,
    swapTxHash: null,
    burnTxHash: null,
    errorMessage: null,
    metadata: {
      dbcPoolAddress: 'DbcPool1111111111111111111111111111111111111',
      dammPoolAddress: 'DammPool11111111111111111111111111111111111',
      agentTokenBindingPda: 'BindingPda111111111111111111111111111111111',
    },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  } as AcpBuybackBurnEntity;
}

describe('AcpBuybackBurnWorker', () => {
  const originalEnv = { ...process.env };
  let walletService: {
    createDbcSmartBuyTr: jest.Mock;
    createAcpBurnTokenTr: jest.Mock;
    executeAcpBuybackBurn: jest.Mock;
  };

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.ACP_BUYBACK_DRY_RUN;
    delete process.env.ACP_BUYBACK_EXECUTOR_WALLET;
    delete process.env.ACP_BUYBACK_SOL_PER_USDC;
    delete process.env.ACP_BUYBACK_SLIPPAGE_BPS;

    walletService = {
      createDbcSmartBuyTr: jest.fn().mockResolvedValue({
        transaction: 'serialized_swap_tx',
        route: 'dbc-smart-buy',
      }),
      createAcpBurnTokenTr: jest.fn().mockResolvedValue({
        transaction: 'serialized_burn_tx',
        instruction: 'spl-burn',
      }),
      executeAcpBuybackBurn: jest.fn().mockResolvedValue({
        success: true,
        swapTxHashes: ['swap_tx_hash'],
        burnTxHash: 'burn_tx_hash',
        burnAmountRaw: '1000000',
      }),
    };
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.clearAllMocks();
  });

  it('marks pending buyback rows complete in dry-run mode', async () => {
    process.env.ACP_BUYBACK_DRY_RUN = 'true';
    const item = makeBuyback();
    const repository = makeRepository([item]);
    const poolRepository = makePoolRepository();
    const worker = new AcpBuybackBurnWorker(
      repository as any,
      poolRepository as any,
      walletService as any,
    );

    const result = await worker.processPending();

    expect(result).toEqual({ processed: 1 });
    expect(item.status).toBe(AcpBuybackBurnStatus.COMPLETED);
    expect(item.swapTxHash).toBe(`dryrun_swap_${item.publicId}`);
    expect(item.burnTxHash).toBe(`dryrun_burn_${item.publicId}`);
    expect(item.metadata).toEqual(expect.objectContaining({ dryRun: true }));
    expect(walletService.createDbcSmartBuyTr).not.toHaveBeenCalled();
    expect(walletService.createAcpBurnTokenTr).not.toHaveBeenCalled();
    expect(walletService.executeAcpBuybackBurn).not.toHaveBeenCalled();
  });

  it('executes a Meteora DBC buyback and burn for pending rows', async () => {
    process.env.ACP_BUYBACK_EXECUTOR_WALLET =
      'ExecutorWallet1111111111111111111111111111111';
    process.env.ACP_BUYBACK_SOL_PER_USDC = '0.25';
    process.env.ACP_BUYBACK_SLIPPAGE_BPS = '250';
    const item = makeBuyback({ amountUsdc: '1.500000' });
    const repository = makeRepository([item]);
    const poolRepository = makePoolRepository();
    const worker = new AcpBuybackBurnWorker(
      repository as any,
      poolRepository as any,
      walletService as any,
    );

    await worker.processPending();

    expect(walletService.executeAcpBuybackBurn).toHaveBeenCalledWith({
      executorWallet: 'ExecutorWallet1111111111111111111111111111111',
      tokenMint: 'TokenMint1111111111111111111111111111111111111',
      poolAddress: 'DbcPool1111111111111111111111111111111111111',
      configAddress: 'DbcConfig111111111111111111111111111111111111',
      amountSol: 0.375,
      slippageBps: 250,
      dammPoolAddress: 'DammPool11111111111111111111111111111111111',
    });
    expect(walletService.createDbcSmartBuyTr).not.toHaveBeenCalled();
    expect(item.status).toBe(AcpBuybackBurnStatus.COMPLETED);
    expect(item.swapTxHash).toBe('swap_tx_hash');
    expect(item.burnTxHash).toBe('burn_tx_hash');
    expect(item.metadata).toEqual(
      expect.objectContaining({
        executorWallet: 'ExecutorWallet1111111111111111111111111111111',
        amountSol: 0.375,
        configAddress: 'DbcConfig111111111111111111111111111111111111',
        swapTxHashes: ['swap_tx_hash'],
        burnAmountRaw: '1000000',
      }),
    );
  });

  it('can fall back to preparing a DBC buy transaction when auto execution is disabled', async () => {
    process.env.ACP_BUYBACK_AUTO_EXECUTE = 'false';
    process.env.ACP_BUYBACK_EXECUTOR_WALLET =
      'ExecutorWallet1111111111111111111111111111111';
    process.env.ACP_BUYBACK_SOL_PER_USDC = '0.25';
    process.env.ACP_BUYBACK_SLIPPAGE_BPS = '250';
    const item = makeBuyback({ amountUsdc: '1.500000' });
    const repository = makeRepository([item]);
    const poolRepository = makePoolRepository();
    const worker = new AcpBuybackBurnWorker(
      repository as any,
      poolRepository as any,
      walletService as any,
    );

    await worker.processPending();

    expect(walletService.createDbcSmartBuyTr).toHaveBeenCalledWith({
      walletAddress: 'ExecutorWallet1111111111111111111111111111111',
      poolAddress: 'DbcPool1111111111111111111111111111111111111',
      configAddress: 'DbcConfig111111111111111111111111111111111111',
      amountSol: 0.375,
      slippageBps: 250,
      dammPoolAddress: 'DammPool11111111111111111111111111111111111',
    });
    expect(item.status).toBe(AcpBuybackBurnStatus.SWAP_TX_READY);
    expect(item.metadata).toEqual(
      expect.objectContaining({
        executorWallet: 'ExecutorWallet1111111111111111111111111111111',
        amountSol: 0.375,
        configAddress: 'DbcConfig111111111111111111111111111111111111',
        swapTransaction: {
          transaction: 'serialized_swap_tx',
          route: 'dbc-smart-buy',
        },
      }),
    );
  });

  it('auto-executes an existing swap-ready row using the prepared amount', async () => {
    process.env.ACP_BUYBACK_EXECUTOR_WALLET =
      'ExecutorWallet1111111111111111111111111111111';
    const item = makeBuyback({
      status: AcpBuybackBurnStatus.SWAP_TX_READY,
      metadata: {
        dbcPoolAddress: 'DbcPool1111111111111111111111111111111111111',
        dammPoolAddress: 'DammPool11111111111111111111111111111111111',
        configAddress: 'PreparedConfig111111111111111111111111111111',
        amountSol: 0.25,
      },
    });
    const repository = makeRepository([item]);
    const poolRepository = makePoolRepository();
    const worker = new AcpBuybackBurnWorker(
      repository as any,
      poolRepository as any,
      walletService as any,
    );

    await worker.processPending();

    expect(walletService.executeAcpBuybackBurn).toHaveBeenCalledWith({
      executorWallet: 'ExecutorWallet1111111111111111111111111111111',
      tokenMint: 'TokenMint1111111111111111111111111111111111111',
      poolAddress: 'DbcPool1111111111111111111111111111111111111',
      configAddress: 'PreparedConfig111111111111111111111111111111',
      amountSol: 0.25,
      slippageBps: 500,
      dammPoolAddress: 'DammPool11111111111111111111111111111111111',
    });
    expect(item.status).toBe(AcpBuybackBurnStatus.COMPLETED);
  });

  it('prepares an SPL burn transaction after swap submission', async () => {
    process.env.ACP_BUYBACK_EXECUTOR_WALLET =
      'ExecutorWallet1111111111111111111111111111111';
    const item = makeBuyback({
      status: AcpBuybackBurnStatus.SWAP_SUBMITTED,
      swapTxHash: 'swap_tx_hash',
      metadata: {
        burnAmountRaw: '1000000',
      },
    });
    const repository = makeRepository([item]);
    const poolRepository = makePoolRepository();
    const worker = new AcpBuybackBurnWorker(
      repository as any,
      poolRepository as any,
      walletService as any,
    );

    await worker.processPending();

    expect(walletService.createAcpBurnTokenTr).toHaveBeenCalledWith({
      ownerWallet: 'ExecutorWallet1111111111111111111111111111111',
      tokenMint: 'TokenMint1111111111111111111111111111111111111',
      amountRaw: '1000000',
    });
    expect(item.status).toBe(AcpBuybackBurnStatus.BURN_TX_READY);
    expect(item.metadata).toEqual(
      expect.objectContaining({
        burnTransaction: {
          transaction: 'serialized_burn_tx',
          instruction: 'spl-burn',
        },
      }),
    );
  });

  it('records a retryable failure when required executor env is missing', async () => {
    const item = makeBuyback();
    const repository = makeRepository([item]);
    const poolRepository = makePoolRepository();
    const worker = new AcpBuybackBurnWorker(
      repository as any,
      poolRepository as any,
      walletService as any,
    );

    await worker.processPending();

    expect(item.status).toBe(AcpBuybackBurnStatus.FAILED);
    expect(item.errorMessage).toBe('ACP_BUYBACK_EXECUTOR_WALLET is required');
    expect(walletService.createDbcSmartBuyTr).not.toHaveBeenCalled();
    expect(walletService.executeAcpBuybackBurn).not.toHaveBeenCalled();
  });
});
