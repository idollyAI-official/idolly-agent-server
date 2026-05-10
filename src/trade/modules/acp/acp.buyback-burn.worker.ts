import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  AcpBuybackBurnEntity,
  AcpBuybackBurnStatus,
} from '@src/common/db/entities/acp.buyback-burn.entity';
import { DbcPoolEntity } from '@src/common/db/entities/dbc.pool.entity';
import { WalletService } from '@src/modules/wallet/services/wallet.service';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { InjectAcpRepository } from './acp.db';

@Injectable()
export class AcpBuybackBurnWorker {
  private readonly logger = new Logger(AcpBuybackBurnWorker.name);

  constructor(
    @InjectAcpRepository(AcpBuybackBurnEntity)
    private readonly buybackBurnRepository: Repository<AcpBuybackBurnEntity>,
    @InjectRepository(DbcPoolEntity)
    private readonly poolRepository: Repository<DbcPoolEntity>,
    private readonly walletService: WalletService,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async runCron() {
    if (process.env.ACP_BUYBACK_WORKER_ENABLED !== 'true') return;
    await this.processPending();
  }

  async processPending(limit = Number(process.env.ACP_BUYBACK_BATCH_LIMIT ?? 5)) {
    const statuses = [
      AcpBuybackBurnStatus.PENDING,
      AcpBuybackBurnStatus.SWAP_SUBMITTED,
    ];
    if (process.env.ACP_BUYBACK_AUTO_EXECUTE !== 'false') {
      statuses.push(AcpBuybackBurnStatus.SWAP_TX_READY);
    }

    const items = await this.buybackBurnRepository.find({
      where: {
        status: In(statuses),
      },
      order: { createdAt: 'ASC' },
      take: limit,
    });

    for (const item of items) {
      await this.processOne(item);
    }

    return { processed: items.length };
  }

  private async processOne(item: AcpBuybackBurnEntity) {
    const initialStatus = item.status;
    item.status = AcpBuybackBurnStatus.PROCESSING;
    item.errorMessage = null;
    item.metadata = {
      ...(item.metadata || {}),
      processingStartedAt: new Date().toISOString(),
      worker: 'AcpBuybackBurnWorker',
    };
    await this.buybackBurnRepository.save(item);

    try {
      if (initialStatus === AcpBuybackBurnStatus.SWAP_SUBMITTED) {
        await this.prepareBurnTransaction(item);
        return;
      }

      if (process.env.ACP_BUYBACK_DRY_RUN === 'true') {
        item.status = AcpBuybackBurnStatus.COMPLETED;
        item.swapTxHash = `dryrun_swap_${item.publicId}`;
        item.burnTxHash = `dryrun_burn_${item.publicId}`;
        item.metadata = {
          ...(item.metadata || {}),
          dryRun: true,
          completedAt: new Date().toISOString(),
        };
        await this.buybackBurnRepository.save(item);
        return;
      }

      const executorWallet = process.env.ACP_BUYBACK_EXECUTOR_WALLET;
      if (!executorWallet) {
        throw new Error('ACP_BUYBACK_EXECUTOR_WALLET is required');
      }

      const dbcPoolAddress = item.metadata?.dbcPoolAddress;
      if (!dbcPoolAddress) {
        throw new Error('dbcPoolAddress is required in buyback metadata');
      }
      const pool = await this.poolRepository.findOne({
        where: { poolAddress: dbcPoolAddress },
        relations: ['config'],
      });
      const configAddress =
        item.metadata?.configAddress || pool?.config?.configAddress;
      if (!configAddress) {
        throw new Error('configAddress is required for DBC buyback swap');
      }

      const metadataAmountSol = Number(item.metadata?.amountSol || 0);
      const solPerUsdc = Number(process.env.ACP_BUYBACK_SOL_PER_USDC || 0);
      if (
        (!Number.isFinite(metadataAmountSol) || metadataAmountSol <= 0) &&
        (!Number.isFinite(solPerUsdc) || solPerUsdc <= 0)
      ) {
        throw new Error('ACP_BUYBACK_SOL_PER_USDC is required until a USDC->SOL route is implemented');
      }

      const amountSol =
        Number.isFinite(metadataAmountSol) && metadataAmountSol > 0
          ? metadataAmountSol
          : Number((Number(item.amountUsdc) * solPerUsdc).toFixed(9));
      if (!Number.isFinite(amountSol) || amountSol <= 0) {
        throw new Error(`Invalid buyback amount: ${item.amountUsdc} USDC`);
      }

      if (process.env.ACP_BUYBACK_AUTO_EXECUTE !== 'false') {
        const execution = await this.walletService.executeAcpBuybackBurn({
          executorWallet,
          tokenMint: item.linkedTokenMint,
          poolAddress: dbcPoolAddress,
          configAddress,
          amountSol,
          slippageBps: Number(process.env.ACP_BUYBACK_SLIPPAGE_BPS ?? 500),
          dammPoolAddress: item.metadata?.dammPoolAddress,
        });

        const swapTxHashes = Array.isArray(execution?.swapTxHashes)
          ? execution.swapTxHashes
          : [];
        item.status = AcpBuybackBurnStatus.COMPLETED;
        item.swapTxHash = swapTxHashes[0] ?? null;
        item.burnTxHash = execution?.burnTxHash ?? null;
        item.metadata = {
          ...(item.metadata || {}),
          executorWallet,
          amountSol,
          configAddress,
          swapTxHashes,
          burnAmountRaw: execution?.burnAmountRaw,
          buybackExecution: execution,
          completedAt: new Date().toISOString(),
          note:
            'Buyback and burn were executed automatically by the ACP buyback worker.',
        };
        await this.buybackBurnRepository.save(item);
        return;
      }

      const swapTransaction = await this.walletService.createDbcSmartBuyTr({
        walletAddress: executorWallet,
        poolAddress: dbcPoolAddress,
        configAddress,
        amountSol,
        slippageBps: Number(process.env.ACP_BUYBACK_SLIPPAGE_BPS ?? 500),
        dammPoolAddress: item.metadata?.dammPoolAddress,
      });

      item.status = AcpBuybackBurnStatus.SWAP_TX_READY;
      item.metadata = {
        ...(item.metadata || {}),
        executorWallet,
        amountSol,
        configAddress,
        swapTransaction,
        swapPreparedAt: new Date().toISOString(),
        note:
          'Swap transaction is prepared. Sign/send it from the buyback executor, then attach swap/burn tx hashes to complete proof.',
      };
      await this.buybackBurnRepository.save(item);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`[ACP buyback] ${item.publicId} failed: ${message}`);
      item.status = AcpBuybackBurnStatus.FAILED;
      item.errorMessage = message;
      item.metadata = {
        ...(item.metadata || {}),
        failedAt: new Date().toISOString(),
      };
      await this.buybackBurnRepository.save(item);
    }
  }

  private async prepareBurnTransaction(item: AcpBuybackBurnEntity) {
    const executorWallet = process.env.ACP_BUYBACK_EXECUTOR_WALLET;
    if (!executorWallet) {
      throw new Error('ACP_BUYBACK_EXECUTOR_WALLET is required');
    }

    const burnAmountRaw = item.metadata?.burnAmountRaw;
    if (!burnAmountRaw) {
      throw new Error('metadata.burnAmountRaw is required after swap submission');
    }

    const burnTransaction = await this.walletService.createAcpBurnTokenTr({
      ownerWallet: executorWallet,
      tokenMint: item.linkedTokenMint,
      amountRaw: String(burnAmountRaw),
    });

    item.status = AcpBuybackBurnStatus.BURN_TX_READY;
    item.metadata = {
      ...(item.metadata || {}),
      burnTransaction,
      burnPreparedAt: new Date().toISOString(),
      note:
        'Burn transaction is prepared. Sign/send it from the buyback executor, then record burnTxHash and mark COMPLETED.',
    };
    await this.buybackBurnRepository.save(item);
  }
}
