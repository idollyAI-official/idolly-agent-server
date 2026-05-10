import { HttpService } from '@nestjs/axios';
import {
  BadRequestException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { BlockchainVM, UseYnType } from '@src/common/constants';
import { AssetEntity } from '@src/common/db/entities/asset.entity';
import { BlockchainVmEntity } from '@src/common/db/entities/blockchain.vm.entity';
import { WalletAddrEntity } from '@src/common/db/entities/wallet.addr.entity';
import { WalletBalanceEntity } from '@src/common/db/entities/wallet.balance.entity';
import { exceptions } from '@src/common/exceptions/exception.config';
import { encryptPrivateKey } from '@src/common/lib/crypto';
import { UserService } from '@src/modules/user/services/user.service';
import { EntityManager, FindOptionsWhere, In, Not, Repository } from 'typeorm';
import { RegisterAssetDto } from '../dtos/regiser.asset.dto';
import { BlockchainVMRepository } from '../repositories/blockchain.vm.repository';
import { WalletAddrRepository } from '../repositories/wallet.addr.repository';
import { WalletHttpClient } from '../https/wallet.http.client';
import { UserEntity } from '@src/common/db/entities/user.entity';
import { RequestTransferTrDto } from '../dtos/request.transfer.tr.dto';
import { RequestSendSignTrDto } from '../dtos/request.send.sign.tr.dto';
import { RequestTokenInfo } from '../dtos/requset.token.info.dto';
import { RequestNetworkInfoDto } from '../dtos/request.network.info.dto';
import { NetworkRepository } from '../repositories/network.repository';
import BigNumber from 'bignumber.js';
import { UpdateBalanceHistDto } from '../dtos/update.balance.hist.dto';
import { WalletBalanceHistEntity } from '@src/common/db/entities/wallet.balance.hist.entity';
import { AlchemyHttpClient } from '../https/alchemy.http.client';
import { WalletTxRepository } from '../repositories/wallet.tx.repository';
import { WalletTxEntity } from '@src/common/db/entities/transaction.entity';
import { RequestTransferFeeTrDto } from '../dtos/request.transfer.fee.tr.dto';
import { AlchemyWbhRepository } from '../repositories/alchemy.wbh.repository';
import { AlchemyWbhAddrRepository } from '../repositories/alchemy.wbh.addr.repository';
import { AlchemyWebhookAddressEntity } from '@src/common/db/entities/alchemy.webhook.address.entity';
import { AssetRepository } from '@src/modules/transaction/repositories/asset.repository';
import { RequestDbcTradeHistDto } from '../dtos/request.trade.hist.dto';
import { RequestDbcHoldersDto } from '../dtos/request.token.holder.dto';
import {
  RequestDbcCreatePoolTrDto,
  RequestDbcSmartBuyTrDto,
  RequestDbcSmartSellTrDto,
  RequestDbcTxResultDto,
} from '../dtos/request.dbc.dto';
import {
  BatchTokenMetricsResponse,
  RequestBatchTokenMetricsDto,
} from '@src/modules/trade/dtos/trade.dto';
import { GetDbcFeeInfoResponseDto } from '../dtos/request.claim.dbc.fee.dto';
import {
  DbcClaimFeeTrDto,
  DbcClaimFeeTrResponseDto,
  RequestDbcBatchClaimDto,
  WalletBatchClaimResponse,
} from '../dtos/request.get.dbc.fee.info.dto';
import {
  CreateDbcFeeVaultDto,
  CreateDbcFeeVaultResponseDto,
  DbcLazyClaimDto,
  DbcLazyClaimResponseDto,
} from '../dtos/request.dbc.fee.vault.dto';
import {
  ClaimSolResponseDto,
  RequestClaimSolDto,
} from '../dtos/request.claim.so.dto';
import { TradeService } from '@src/modules/trade/services/trade.service';

@Injectable()
export class WalletService {
  constructor(
    @Inject(Logger)
    private readonly logger = new Logger(WalletService.name),
    @InjectRepository(WalletAddrEntity)
    private repo: Repository<WalletAddrEntity>,
    @InjectRepository(WalletBalanceEntity)
    private walletBalanceEntity: Repository<WalletBalanceEntity>,
    @InjectRepository(AssetEntity)
    private assetEntity: Repository<AssetEntity>,
    private readonly httpService: HttpService,
    @Inject(forwardRef(() => UserService))
    private readonly userService: UserService,
    private blockchainVMRepository: BlockchainVMRepository,
    private walletAddrRepository: WalletAddrRepository,
    private walletHttpClient: WalletHttpClient,
    private networkRepository: NetworkRepository,
    private readonly alchemyHttpClient: AlchemyHttpClient,
    private walletTxRepository: WalletTxRepository,
    @InjectRepository(WalletBalanceHistEntity)
    private walletBalanceHistEntity: Repository<WalletBalanceHistEntity>,
    private readonly alchemyWbhRepository: AlchemyWbhRepository,
    private readonly alchemyWbhAddrRepository: AlchemyWbhAddrRepository,
    private readonly assetRepository: AssetRepository,
    @Inject(forwardRef(() => TradeService))
    private readonly tradeService: TradeService,
  ) {}

  /**
   * address   : 입금 지갑
   * asset     : 'USDT' | 'USDC'
   * network   : 'ETHEREUM' | 'ARBITRUM' …
   * depositAmount : 웹훅 payload 에서 받은 실제 입금액
   */

  // ** 중요!! 토큰 출금시 주의 사항
  // il_wallet_balance 에 대한값 0으로 만들어줘야함. 그래야 다음 잔고 반영
  // async checkWalletBalanceChange(
  //   address: string,
  //   asset: string,
  //   network: string,
  //   depositAmount: string | number,
  // ) {
  //   try {
  //     /* 0. 준비 */
  //     const depositBN = new BigNumber(depositAmount ?? 0);
  //     if (depositBN.isZero()) return { changedValue: '0', storedBalance: '0' };

  //     /* 1. 식별 & DB 잔고 */
  //     const assetId = await this.getNetworkAssetIndex(asset, network);
  //     const wallet = await this.walletAddrRepository.findOne({
  //       address,
  //       addrType: 'D',
  //     });
  //     if (!wallet) return { changedValue: '0', storedBalance: '0' };

  //     const balEnt = await this.walletBalanceEntity.findOne({
  //       where: { userId: wallet.userId, walletId: wallet.walletId, assetId },
  //     });
  //     const storedBN = new BigNumber(balEnt?.balance ?? 0);

  //     /* 2. 온체인 잔고 호출 */
  //     const chainResp = await this.walletHttpClient.getWalletsAggregate(
  //       asset,
  //       [address],
  //       network,
  //     );

  //     // const chainResp = [{ asset:'USDC', value:'116.98' }]

  //     const chainBN = new BigNumber(chainResp?.[0]?.value ?? 0);

  //     /* 3. 차액 계산 */
  //     const diffBN = chainBN.minus(storedBN);
  //     if (diffBN.isZero())
  //       return { changedValue: '0', storedBalance: storedBN.toFixed(18) };

  //     /* 4. diff ↔ depositAmount 검증 (오차 1e-12 허용) */
  //     const EPS = 1e-12;
  //     if (!diffBN.minus(depositBN).abs().isLessThan(EPS)) {
  //       this.logger.warn(
  //         `[DepositMismatch] addr=${address} net=${network} ` +
  //           `deposit=${depositBN} diff=${diffBN} → 무시`,
  //       );
  //       return { changedValue: '0', storedBalance: storedBN.toFixed(18) };
  //     }

  //     /* 5. DB 잔고 반영 */
  //     await this.updateBalanceWithHist({
  //       changedValue: diffBN.toFixed(18),
  //       userId: wallet.userId,
  //       assetId,
  //       walletId: wallet.walletId,
  //       originalValue: storedBN.toFixed(18),
  //     });

  //     this.logger.log(
  //       `[BalanceSync] ${asset} net=${network} addr=${address} ` +
  //         `+${diffBN.toFixed()} (prev ${storedBN.toFixed()} → ${chainBN.toFixed()})`,
  //     );

  //     return {
  //       changedValue: diffBN.toFixed(18),
  //       storedBalance: storedBN.toFixed(18),
  //     };
  //   } catch (error) {
  //     this.logger.error(
  //       `[wallet - checkWalletBalanceChange] input={${address},${asset},${network}} err=${error.message}`,
  //     );
  //     throw new BadRequestException(error.message);
  //   }
  // }

  /**
   * 배치 토큰 메트릭스 조회
   * Explorer 목록에서 실시간 가격/진행률 데이터 조회용
   */
  async getBatchTokenMetrics(
    options: RequestBatchTokenMetricsDto,
  ): Promise<BatchTokenMetricsResponse | null> {
    try {
      const metrics = await this.walletHttpClient.getBatchTokenMetrics(options);
      return metrics;
    } catch (error) {
      this.logger.error(
        `[wallet - getBatchTokenMetrics] : {
          "input": "${JSON.stringify(options)}",
          "error": "${error.message}"
        }`,
      );
      throw new BadRequestException(error.message);
    }
  }

  async checkWalletBalanceChange(
    address: string,
    asset: string,
    network: string,
    depositAmount: string | number,
  ) {
    try {
      /* 0. 준비 */
      const depositBN = new BigNumber(depositAmount ?? 0);
      if (depositBN.isZero()) return { changedValue: '0', storedBalance: '0' };

      /* 1. 식별 & DB 잔고 */
      const assetId = await this.getNetworkAssetIndex(asset, network);
      const wallet = await this.walletAddrRepository.findOne({
        address,
        addrType: 'D',
      });
      if (!wallet) return { changedValue: '0', storedBalance: '0' };

      const balEnt = await this.walletBalanceEntity.findOne({
        where: { userId: wallet.userId, walletId: wallet.walletId, assetId },
      });
      const storedBN = new BigNumber(balEnt?.balance ?? 0);

      /* 2. 온체인 잔고 호출 */
      const chainResp = await this.walletHttpClient.getWalletsAggregate(
        asset,
        [address],
        network,
      );
      const chainBN = new BigNumber(chainResp?.[0]?.value ?? 0);

      /* 3. 차액 계산 */
      const diffBN = chainBN.minus(storedBN);
      const EPS = new BigNumber(1e-12);

      // 인덱서 지연: 체인 diff 가 deposit 보다 작은 경우 → 지금은 반영하지 않음(재시도 유도)
      if (depositBN.minus(diffBN).isGreaterThan(EPS) || diffBN.isZero()) {
        // 예: deposit=0.01, diff=0 → 아직 반영 안됨
        this.logger.debug(
          `[ChainLag] addr=${address} net=${network} deposit=${depositBN.toFixed()} diff=${diffBN.toFixed()} -> skip`,
        );
        return { changedValue: '0', storedBalance: storedBN.toFixed(18) };
      }

      // ====== B 케이스 포함: 체인 diff ≥ deposit → DB 를 체인과 동기화 ======
      // DB가 체인으로 수렴하도록 diff 전체를 반영 (최종 DB = chainBN)
      const applyBN = diffBN;

      if (diffBN.minus(depositBN).isGreaterThan(EPS)) {
        // 과거 미반영분이 함께 반영되는 화해 상황
        this.logger.warn(
          `[Reconcile->Chain] addr=${address} net=${network} deposit=${depositBN.toFixed()} ` +
            `diff=${diffBN.toFixed()} -> apply(full diff)=${applyBN.toFixed()} (DB→${storedBN
              .plus(applyBN)
              .toFixed()} == chain ${chainBN.toFixed()})`,
        );
      }

      /* 4. DB 잔고 반영 (applyBN 만큼) → 결과적으로 DB == chainBN */
      await this.updateBalanceWithHist({
        changedValue: applyBN.toFixed(18), // = chain - stored
        userId: wallet.userId,
        assetId,
        walletId: wallet.walletId,
        originalValue: storedBN.toFixed(18),
      });

      this.logger.log(
        `[BalanceSync] ${asset} net=${network} addr=${address} ` +
          `+${applyBN.toFixed()} (prev ${storedBN.toFixed()} → ${storedBN
            .plus(applyBN)
            .toFixed()}; chain ${chainBN.toFixed()})`,
      );

      return {
        changedValue: applyBN.toFixed(18),
        storedBalance: storedBN.toFixed(18),
      };
    } catch (error) {
      this.logger.error(
        `[wallet - checkWalletBalanceChange] input={${address},${asset},${network}} err=${error.message}`,
      );
      throw new BadRequestException(error.message);
    }
  }

  async getNetworkInfo(options: RequestNetworkInfoDto) {
    try {
      const { network } = options;

      const networkInfo = await this.networkRepository.findOne({
        networkNm: network,
      });

      if (!networkInfo) {
        throw exceptions.Network.FailedGetNetwork;
      }

      return networkInfo;
    } catch (error) {
      this.logger.error(
        `[wallet - getNetworkInfo] : {
          "input": {
            "network":"${JSON.stringify(options)}"
          },
          "error":"${error.message}"
        }`,
      );
      throw new BadRequestException(error.message);
    }
  }

  async getNetworkById(networkId: number) {
    try {
      const networkInfo = await this.networkRepository.findOne({
        id: networkId,
      });

      if (!networkInfo) {
        throw exceptions.Network.FailedGetNetwork;
      }

      return networkInfo;
    } catch (error) {
      this.logger.error(
        `[wallet - getNetworkInfo] : {
          "input": {
            "id":"${JSON.stringify(networkId)}"
          },
          "error":"${error.message}"
        }`,
      );
      throw new BadRequestException(error.message);
    }
  }

  async checkTokenInfo(options: RequestTokenInfo) {
    try {
      const tokenInfo = await this.walletHttpClient.getTokenInfo(options);

      return tokenInfo;
    } catch (error) {
      this.logger.error(
        `[wallet - checkTokenInfo] : {
          "input": {
            "address":"${JSON.stringify(options)}"
          },
          "error":"${error.message}"
        }`,
      );
      throw new BadRequestException(error.message);
    }
  }

  async getDbcTxResult(options: RequestDbcTxResultDto) {
    try {
      const dbcTxResult = await this.walletHttpClient.getDbcTxResult(options);

      return dbcTxResult;
    } catch (error) {
      this.logger.error(
        `[wallet - getDbcTxResult] : {
          "input": {
            "address":"${JSON.stringify(options)}"
          },
          "error":"${error.message}"
        }`,
      );
      throw new BadRequestException(error.message);
    }
  }

  async getTradeHist(options: RequestDbcTradeHistDto) {
    try {
      const tradehists = await this.walletHttpClient.getTradeHist(options);

      return tradehists;
    } catch (error) {
      this.logger.error(
        `[wallet - getTradeHist] : {
          "input": {
            "address":"${JSON.stringify(options)}"
          },
          "error":"${error.message}"
        }`,
      );
      throw new BadRequestException(error.message);
    }
  }

  async getTokenHolder(options: RequestDbcHoldersDto) {
    try {
      const tokenholders = await this.walletHttpClient.getTokenHolder(options);

      return tokenholders;
    } catch (error) {
      this.logger.error(
        `[wallet - getTokenHolder] : {
          "input": {
            "address":"${JSON.stringify(options)}"
          },
          "error":"${error.message}"
        }`,
      );
      throw new BadRequestException(error.message);
    }
  }

  async getTokenInfo(options: RequestTokenInfo) {
    try {
      const tokenInfo = await this.walletHttpClient.getTokenInfo(options);

      return tokenInfo;
    } catch (error) {
      this.logger.error(
        `[wallet - checkTokenInfo] : {
          "input": {
            "address":"${JSON.stringify(options)}"
          },
          "error":"${error.message}"
        }`,
      );
      throw new BadRequestException(error.message);
    }
  }

  async createDbcSmartBuyTr(options: RequestDbcSmartBuyTrDto) {
    try {
      const dbcSmartBuyTr = await this.walletHttpClient.createDbcSmartBuyTr(
        options,
      );

      return dbcSmartBuyTr;
    } catch (error) {
      this.logger.error(
        `[wallet - createDbcSmartBuyTr] : {
          "input": {
            "address":"${JSON.stringify(options)}"
          },
          "error":"${error.message}"
        }`,
      );
      throw new BadRequestException(error.message);
    }
  }

  async createDbcSmartSellTr(options: RequestDbcSmartSellTrDto) {
    try {
      const dbcSmartSellTr = await this.walletHttpClient.createDbcSmartSellTr(
        options,
      );

      return dbcSmartSellTr;
    } catch (error) {
      this.logger.error(
        `[wallet - createDbcSmartSellTr] : {
          "input": {
            "address":"${JSON.stringify(options)}"
          },
          "error":"${error.message}"
        }`,
      );
      throw new BadRequestException(error.message);
    }
  }

  async createDbcPoolTr(options: RequestDbcCreatePoolTrDto) {
    try {
      const dbcPoolTr = await this.walletHttpClient.createDbcPoolTr(options);

      return dbcPoolTr;
    } catch (error) {
      this.logger.error(
        `[wallet - createDbcPoolTr] : {
          "input": {
            "address":"${JSON.stringify(options)}"
          },
          "error":"${error.message}"
        }`,
      );
      throw new BadRequestException(error.message);
    }
  }

  async getUserWalletWithNetwork(userId: number, network: string) {
    try {
      const userWallet = await this.walletAddrRepository.findOne(
        { userId: userId, blockchainVM: network, addrType: 'U' },
        [],
      );

      if (!userWallet) {
        throw exceptions.Wallet.NoExistsUserWallet;
      }

      return userWallet;
    } catch (error) {
      this.logger.error(
        `[wallet - getUserWalletWithNetwork] : {
          "input": {
            "userId":"${JSON.stringify(userId)}"
          },
          "error":"${error.message}"
        }`,
      );
      throw new BadRequestException(error.message);
    }
  }

  async createTransferTR(options: RequestTransferTrDto) {
    try {
      const transferTr = await this.walletHttpClient.createTransferTR(options);

      return transferTr;
    } catch (error) {
      this.logger.error(
        `[wallet - createTransferTR] : {
          "input": {
            "address":"${JSON.stringify(options)}"
          },
          "error":"${error.message}"
        }`,
      );
      throw new BadRequestException(error.message);
    }
  }

  async createTransferFeeTR(options: RequestTransferFeeTrDto) {
    try {
      const transferTr = await this.walletHttpClient.createTransferFeeTR(
        options,
      );

      return transferTr;
    } catch (error) {
      this.logger.error(
        `[wallet - createTransferFeeTR] : {
          "input": {
            "address":"${JSON.stringify(options)}"
          },
          "error":"${error.message}"
        }`,
      );
      throw new BadRequestException(error.message);
    }
  }

  async sendTransferTR(options: RequestSendSignTrDto) {
    try {
      const transferTr = await this.walletHttpClient.sendTransferTR(options);

      return transferTr;
    } catch (error) {
      this.logger.error(
        `[wallet - sendTransferTR] : {
          "input": {
            "address":"${JSON.stringify(options)}"
          },
          "error":"${error.message}"
        }`,
      );
      throw new BadRequestException(error.message);
    }
  }

  async getWalletInfo(user: UserEntity, type?: string) {
    try {
      const queryConditions: any = {
        userId: user.id,
        addrType: 'U',
      };

      if (type) {
        queryConditions.blockchainVM = type;
      }

      const userWallets = await this.walletAddrRepository.find(queryConditions);

      return userWallets;
    } catch (error) {
      console.error('Failed to fetch user wallet info:', error);
      throw new BadRequestException(error.message);
    }
  }

  async getWalletBalance(user: UserEntity) {
    try {
      const userWallet = await this.walletAddrRepository.findOne({
        userId: user.id,
        addrType: 'U',
        blockchainVM: BlockchainVM.SOLANA_RUNTIME,
      });

      const userSolAddr = userWallet.address;

      const usdtBalance = await this.walletHttpClient.getSolBalance(
        userSolAddr,
        'USDT',
      );
      const usdcBalance = await this.walletHttpClient.getSolBalance(
        userSolAddr,
        'USDC',
      );
      const solBalance = await this.walletHttpClient.getSolBalance(
        userSolAddr,
        'SOL',
      );

      return {
        usdtBalance: usdtBalance[0]?.value || '0.000000',
        usdcBalance: usdcBalance[0]?.value || '0.000000',
        solBalance: solBalance[0]?.value || '0.000000',
      };
    } catch (error) {
      console.error('Failed to fetch user wallet info:', error);
      throw new BadRequestException(error.message);
    }
  }

  async generateDepositWalletBalancesManager(
    manager: EntityManager,
    walletId: number,
    userId: number,
  ) {
    try {
      await manager.transaction(async (entityManager) => {
        const assets = await this.getAssetsWithBalance();

        if (assets.length === 0) {
          throw exceptions.Wallet.AssetNotFound;
        }

        const balanceEntities = assets.map((asset) => {
          const balanceEntity = new WalletBalanceEntity();
          balanceEntity.userId = userId;
          balanceEntity.walletId = walletId;
          balanceEntity.assetId = asset.id;
          balanceEntity.balance = '0';
          return balanceEntity;
        });

        await entityManager.save(balanceEntities);
      });
    } catch (error) {
      console.error('Failed to save wallet balances:', error);
      throw new BadRequestException(error.message);
    }
  }

  async generateDepositWalletBalances(walletId: number, userId: number) {
    try {
      const assets = await this.getAssetsWithBalance();

      if (assets.length === 0) {
        throw exceptions.Wallet.AssetNotFound;
      }

      for (const asset of assets) {
        const existingBalance = await this.walletBalanceEntity.findOne({
          where: {
            userId: userId,
            walletId: walletId,
            assetId: asset.id,
          },
        });

        if (!existingBalance) {
          const balanceEntity = new WalletBalanceEntity();
          balanceEntity.userId = userId;
          balanceEntity.walletId = walletId;
          balanceEntity.assetId = asset.id;
          balanceEntity.balance = '0';

          await this.walletBalanceEntity.save(balanceEntity).catch((error) => {
            console.error('Failed to save balance entity:', error);
            throw new BadRequestException(
              'Failed to save wallet balance for asset.',
            );
          });
        }
      }
    } catch (error) {
      console.error('Error during balance generation:', error);
      throw new BadRequestException(error.message);
    }
  }

  async generateDepositWallet(userId: number): Promise<{
    address: string;
  }> {
    try {
      const checkWallet = await this.repo.findOne({
        where: { userId: userId, addrType: 'D' },
      });

      if (checkWallet) {
        throw exceptions.Wallet.AlreadyWalletExist;
      }

      const walletItem = await this.createWallet();

      const walletAddress = walletItem.address;
      const encryptedKey = walletItem.privateKey;
      const multiEncryptedKey = encryptPrivateKey(JSON.stringify(encryptedKey));

      const walletEntity = await this.save({
        userId: userId,
        address: walletAddress,
        privateKey: multiEncryptedKey,
        isInternal: 'Y',
        addrType: 'D',
        addrState: 'A',
        assigner: 'SYS',
      });

      await this.generateDepositWalletBalances(walletEntity.walletId, userId);

      return { address: walletAddress };
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  async generateDepositWithManager(
    userId: number,
    manager: EntityManager,
  ): Promise<{ address: string }> {
    try {
      const checkWallet = await manager.findOne(WalletAddrEntity, {
        where: { userId: userId, addrType: 'D' },
      });

      if (checkWallet) {
        throw exceptions.Wallet.AlreadyWalletExist;
      }

      const walletItem = await this.createWallet();

      const walletAddress = walletItem.address;
      const encryptedKey = walletItem.privateKey;
      const multiEncryptedKey = encryptPrivateKey(JSON.stringify(encryptedKey));

      const walletEntity = await manager.save(WalletAddrEntity, {
        userId: userId,
        address: walletAddress,
        privateKey: multiEncryptedKey,
        isInternal: 'Y',
        addrType: 'D',
        addrState: 'A',
        assigner: 'SYS',
      });

      await this.generateDepositWalletBalancesManager(
        manager,
        walletEntity.walletId,
        userId,
      );

      return { address: walletAddress };
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  async mintCnfts(
    network: string = 'SOLANA',
    address: string,
    rarity: number,
    images,
    type?: string,
  ) {
    try {
      const cnfts = await this.walletHttpClient.mintCnfts(
        network,
        address,
        rarity,
        images,
        type,
      );

      return cnfts;
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  async generateUserWallet(userId: number): Promise<{ address: string }> {
    try {
      const checkWallet = await this.findOne({
        userId: userId,
        addrType: 'U',
      });

      if (checkWallet) {
        throw exceptions.Wallet.AlreadyWalletExist;
      }

      const walletItem = await this.createWallet();

      const walletAddress = walletItem.address;
      const encryptedKey = walletItem.privateKey;
      const multiEncryptedKey = encryptPrivateKey(JSON.stringify(encryptedKey));

      const walletEntity = await this.save({
        userId: userId,
        address: walletAddress,
        privateKey: multiEncryptedKey,
        isInternal: 'Y',
        addrType: 'U',
        addrState: 'A',
        assigner: 'SYS',
      });

      await this.generateDepositWalletBalances(walletEntity.walletId, userId);

      return { address: walletAddress };
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  async getUserWalletAddress(userId: number) {
    try {
      const availableVM = await this.blockchainVMRepository.find({
        useYn: UseYnType.Y,
      });

      const userWallets = await this.walletAddrRepository.find({
        userId: userId,
        addrType: 'U',
      });

      if (!userWallets || userWallets.length === 0) {
        return [];
      }

      const walletMap = userWallets.reduce((acc, wallet) => {
        acc[wallet.blockchainVM] = wallet.address;
        return acc;
      }, {});

      const result = availableVM.map((vm) => ({
        network: vm.blockchainVM,
        address: walletMap[vm.blockchainVM] || null,
      }));

      return result;
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  async registerUserWeb3AuthWallet(
    userId: number,
    evmAddress: string,
    solanaAddress: string,
    aptosAddress?: string,
    manager?: EntityManager,
  ) {
    try {
      const availableVM = await this.blockchainVMRepository.find({
        useYn: UseYnType.Y,
      });

      if (!availableVM) {
        throw exceptions.Wallet.NotAvailableVM;
      }

      // 정상
      // D : 1
      // M : 1

      for (const item of availableVM) {
        const checkWallet = await this.walletAddrRepository.findOne(
          {
            userId: userId,
            blockchainVM: item.blockchainVM,
            addrType: Not(In(['D', 'A'])),
          },
          [],
          manager,
        );

        if (checkWallet && checkWallet.addrType == 'M') {
          await this.walletAddrRepository.update(checkWallet.walletId, {
            address: evmAddress,
            addrType: 'U',
            privateKey: null,
          });
        } else if (checkWallet && checkWallet.addrType == 'U') {
          if (item.blockchainVM == BlockchainVM.EVM && evmAddress) {
            await this.walletAddrRepository.update(checkWallet.walletId, {
              address: evmAddress,
              privateKey: null,
            });
          } else if (
            item.blockchainVM == BlockchainVM.SOLANA_RUNTIME &&
            solanaAddress
          ) {
            await this.walletAddrRepository.update(checkWallet.walletId, {
              address: solanaAddress,
              privateKey: null,
            });
          } else if (
            item.blockchainVM == BlockchainVM.MOVEVM_APTOS &&
            aptosAddress
          ) {
            await this.walletAddrRepository.update(checkWallet.walletId, {
              address: aptosAddress,
              privateKey: null,
            });
          } else {
            continue;
          }
        } else if (
          (checkWallet && checkWallet.addrType == 'D') ||
          (checkWallet && checkWallet.addrType == 'A')
        ) {
          continue;
        } else {
          const walletEntity = new WalletAddrEntity();
          walletEntity.userId = userId;
          walletEntity.isInternal = 'Y';
          walletEntity.addrType = 'U';
          walletEntity.addrState = 'A';
          walletEntity.assigner = 'WEB3AUTH';

          if (item.blockchainVM == BlockchainVM.EVM && evmAddress) {
            walletEntity.address = evmAddress;
            walletEntity.blockchainVM = BlockchainVM.EVM;
          } else if (
            item.blockchainVM == BlockchainVM.MOVEVM_APTOS &&
            aptosAddress
          ) {
            walletEntity.address = aptosAddress;
            walletEntity.blockchainVM = BlockchainVM.MOVEVM_APTOS;
          } else if (
            item.blockchainVM == BlockchainVM.SOLANA_RUNTIME &&
            solanaAddress
          ) {
            walletEntity.address = solanaAddress;
            walletEntity.blockchainVM = BlockchainVM.SOLANA_RUNTIME;
          }

          await this.walletAddrRepository.save(walletEntity, manager);
        }
      }

      return true;
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  async generateUserWalletWithManager(
    userId: number,
    manager: EntityManager,
  ): Promise<{ address: string }> {
    try {
      const checkWallet = await manager.findOne(WalletAddrEntity, {
        where: { userId: userId, addrType: 'U' },
      });

      if (checkWallet) {
        throw exceptions.Wallet.AlreadyWalletExist;
      }

      const walletItem = await this.createWallet();

      const walletAddress = walletItem.address;
      const encryptedKey = walletItem.privateKey;
      const multiEncryptedKey = encryptPrivateKey(JSON.stringify(encryptedKey));

      const walletEntity = await manager.save(WalletAddrEntity, {
        userId: userId,
        address: walletAddress,
        privateKey: multiEncryptedKey,
        isInternal: 'Y',
        addrType: 'U',
        addrState: 'A',
        assigner: 'SYS',
      });

      await this.generateDepositWalletBalancesManager(
        manager,
        walletEntity.walletId,
        userId,
      );

      return { address: walletAddress };
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  async generateUserWeb3WalletWithManager(
    userId: number,
    address: string,
    manager: EntityManager,
  ): Promise<boolean> {
    try {
      const availableVM = await manager.find(BlockchainVmEntity, {
        where: { useYn: UseYnType.Y },
      });

      if (!availableVM || availableVM.length == 0) {
        throw exceptions.Wallet.NotAvailableVM;
      }

      for (const item of availableVM) {
        const checkWallet = await this.findOne(
          {
            userId: userId,
            blockchainVM: item.blockchainVM,
            assigner: 'WEB3AUTH',
          },
          [],
          manager,
        );

        if (checkWallet) {
          continue;
        } else {
          const walletEntity = new WalletAddrEntity();

          walletEntity.userId = userId;
          walletEntity.address = address;
          walletEntity.isInternal = 'Y';
          walletEntity.addrType = 'U';
          walletEntity.addrState = 'A';
          walletEntity.assigner = 'WEB3AUTH';
          walletEntity.blockchainVM = item.blockchainVM;

          await this.save(walletEntity, manager);
        }
      }

      return true;
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  async createWallet() {
    let response;

    try {
      response = await this.httpService.axiosRef.post(
        `${process.env.WALLET_API_URL}/v1/wallets`,
        {},
      );
    } catch (error) {
      throw exceptions.Wallet.WalletCreateExternalError;
    }

    try {
      const dto = response.data || null;

      if (!dto) {
        return null;
      }

      if (dto.status !== 'SUCCESS') {
        throw exceptions.Wallet.FailedCreationWallet;
      } else {
        return dto.data;
      }
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  async getDepositWalletAddress(userId: number) {
    try {
      const userWallet = await this.repo.findOne({
        where: { userId: userId, addrType: 'D' },
      });

      let walletAddress: string;

      if (!userWallet) {
        return null;
      } else {
        walletAddress = userWallet.address;
      }

      return { address: walletAddress };
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  async registerAsset(options: RegisterAssetDto) {
    try {
      await this.assetEntity.save(options);

      const users = await this.userService.find({});

      for (const user of users) {
        const checkWallet = await this.repo.findOne({
          where: { userId: user.id },
        });

        if (!checkWallet) {
          continue;
        }

        await this.generateDepositWalletBalances(checkWallet.walletId, user.id);
      }
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  async changeAssetStatus(assetId: number) {
    try {
      // assetEntity status 변경 필요
      // wallet Balance status 변경 필요
      // credit Price Entity status 변경 필요
      // Membership Price Entity status 변경 필요
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  async getAssets() {
    try {
      const assets = await this.assetEntity.find({
        where: { useYn: UseYnType.Y, walletBalanceYn: UseYnType.Y },
      });

      const formattedAssets = assets.map((asset) => ({
        id: asset.id,
        asset: asset.asset,
        assetEname: asset.assetEname,
        mainnetNm: asset.mainnetNm,
        contractAddr: asset.contractAddr,
        assetImg: asset?.assetImg ?? '',
      }));

      return formattedAssets;
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  async getAssetsWithBalance() {
    try {
      const assets = await this.assetEntity.find({
        where: { useYn: UseYnType.Y, walletBalanceYn: UseYnType.Y },
      });

      const formattedAssets = assets.map((asset) => ({
        id: asset.id,
        asset: asset.asset,
        assetEname: asset.assetEname,
        mainnetNm: asset.mainnetNm,
        contractAddr: asset.contractAddr,
        assetImg: asset?.assetImg ?? '',
      }));

      return formattedAssets;
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  async getNetworkAssetIndex(asset: string, networkNm: string) {
    try {
      const { id } = await this.assetEntity.findOne({
        where: {
          asset: asset,
          mainnetNm: networkNm,
          useYn: UseYnType.Y,
        },
      });

      if (!id) {
        throw exceptions.Wallet.NoExistsTokenInfo;
      }

      return id;
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  async getNetworkAsset(asset: string, networkNm: string) {
    try {
      const tokenInfo = await this.assetEntity.findOne({
        where: {
          asset: asset,
          mainnetNm: networkNm,
          useYn: UseYnType.Y,
        },
      });

      if (!tokenInfo) {
        throw exceptions.Wallet.NoExistsTokenInfo;
      }

      return tokenInfo;
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  async updateBalanceWithHist(options: UpdateBalanceHistDto) {
    try {
      const { changedValue, userId, assetId, walletId, originalValue } =
        options;

      const walletbalance = await this.walletBalanceEntity.findOne({
        where: {
          userId: userId,
          assetId: assetId,
          walletId: walletId,
        },
      });

      walletbalance.balance = changedValue;

      await this.walletBalanceEntity.update(walletbalance.id, {
        balance: new BigNumber(originalValue)
          .plus(new BigNumber(changedValue))
          .toFixed(18)
          .toString(),
      });

      const walletBalanceHistData = await this.walletBalanceHistEntity
        .createQueryBuilder('walletBalanceHist')
        .where('walletBalanceHist.userId = :userId', { userId })
        .andWhere('walletBalanceHist.walletId = :walletId', { walletId })
        .andWhere('walletBalanceHist.assetId = :assetId', { assetId })
        .orderBy('walletBalanceHist.createdAt', 'DESC')
        .getOne();

      if (!walletBalanceHistData) {
        const recentHistBalance = '0';

        const walletBalanceHistEnttity = new WalletBalanceHistEntity();

        walletBalanceHistEnttity.userId = userId;
        walletBalanceHistEnttity.assetId = assetId;
        walletBalanceHistEnttity.walletId = walletId;
        walletBalanceHistEnttity.prevBalance = recentHistBalance;
        walletBalanceHistEnttity.balance = new BigNumber(originalValue)
          .plus(new BigNumber(changedValue))
          .toFixed(18)
          .toString();

        await this.walletBalanceHistEntity.save(walletBalanceHistEnttity);
      } else {
        const recentHistBalance = walletBalanceHistData.balance;

        const walletBalanceHistEnttity = new WalletBalanceHistEntity();

        walletBalanceHistEnttity.userId = userId;
        walletBalanceHistEnttity.assetId = assetId;
        walletBalanceHistEnttity.walletId = walletId;
        walletBalanceHistEnttity.prevBalance = recentHistBalance;
        walletBalanceHistEnttity.balance = new BigNumber(originalValue)
          .plus(new BigNumber(changedValue))
          .toFixed(18)
          .toString();

        await this.walletBalanceHistEntity.save(walletBalanceHistEnttity);
      }

      // [정상 입급]
      // - 유저가 토큰 입금 했을때 (10 usdt)
      // blockchain 상 balance 조회 (10 usdt)
      // wallet.balance 조회 (0usdt)
      // wallet.balance.hist 저장 (0 -> 10 usdt)
      // wallet.balance 변경 (최근거) (0 -> 10 usdt)
      // [출금]
      // - 출금 기능 실행
      // 기존 유저 지갑 (50 usdt -> 0)
      // wallet.balance 조회 (50usdt)
      // wallet.balance.hist 저장 (50 -> 0 usdt)
      // wallet.balance 변경 (최근거) (50 -> 0 usdt)
      return;
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  async findTokenInfo(
    options: FindOptionsWhere<AssetEntity> | FindOptionsWhere<AssetEntity>[],
  ) {
    return await this.assetRepository.findOne(options);
  }

  async getAssetIndex(asset: string) {
    try {
      const { id } = await this.assetEntity.findOne({
        where: {
          asset: asset,
        },
      });

      if (!id) {
        throw exceptions.Wallet.AlreadyWalletExist;
      }

      return id;
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  async getUSDInfo() {
    try {
      const USDItem = await this.assetEntity.findOne({
        where: { asset: 'USD' },
      });

      return USDItem;
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  async getSolInfo() {
    try {
      const SolanaItems = await this.assetEntity.find({
        where: { mainnetNm: 'SOLANA' },
      });

      return SolanaItems;
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  async save(options, manager?: EntityManager) {
    if (manager) {
      return await manager.save(WalletAddrEntity, options);
    } else {
      return await this.repo.save(options);
    }
  }

  async find(options) {
    return await this.repo.find({ where: options });
  }

  async findOne(options: any, relations?: string[], manager?: EntityManager) {
    if (manager) {
      return await manager.findOne(WalletAddrEntity, {
        where: options,
        relations: relations,
      });
    } else {
      return await this.repo.findOne({
        where: options,
        relations: relations,
      });
    }
  }

  async update(id: number, options) {
    return await this.repo.update(id, options);
  }

  private norm(addr?: string | null): string {
    return (addr ?? '').toLowerCase();
  }

  /** Try to extract an array of addresses from various dashboard payload shapes */
  private pickDashboardAddresses(resp: any): string[] {
    if (Array.isArray(resp)) return resp.map((a) => String(a));
    if (Array.isArray(resp?.addresses))
      return resp.addresses.map((a: any) => String(a));
    if (Array.isArray(resp?.data)) return resp.data.map((a: any) => String(a));
    return [];
  }

  /**
   * Sync all deposit addresses (addrType='D') into the Alchemy dashboard (adds missing)
   * AND then mirror the final dashboard set into il_alchemy_webhook_address.
   *
   * Only addresses that are confirmed to be on the dashboard will be stored locally.
   *
   * @param inChunkSize       chunk size for "select existing local rows" IN() queries
   * @param insertChunkSize   chunk size for bulk local inserts
   * @param dashboardChunkSize chunk size for PATCH /update-webhook-addresses
   */
  async syncDepositAddressesIntoAlchemyWebhooks(
    inChunkSize = 1000,
    insertChunkSize = 1000,
    dashboardChunkSize = 1000,
  ) {
    // 0) Load active webhooks
    const webhooks = await this.alchemyWbhRepository.find({ isActive: true });
    if (!webhooks.length) {
      this.logger.log('[AlchemySync] No active webhooks found.');
      return [];
    }

    // 1) Load all deposit addresses once and normalize
    const deposits = await this.repo.find({
      where: { addrType: 'D' },
      select: ['walletId', 'address', 'addrType'],
    });

    if (!deposits.length) {
      this.logger.log('[AlchemySync] No deposit addresses found.');
      return webhooks.map((w: any) => ({
        webhookId: w.id,
        alchemyId: w.alchemyId,
        name: w.name,
        addedToDashboard: 0,
        alreadyOnDashboard: 0,
        addedToLocal: 0,
        alreadyOnLocal: 0,
        dashboardTotalAfter: 0,
      }));
    }

    // Deduplicate deposit addresses; keep one walletId/addrType for metadata
    const addressToMeta = new Map<
      string,
      { walletId: number | null; addrType: string | null }
    >();
    for (const d of deposits) {
      if (!d.address) continue;
      const a = this.norm(d.address);
      if (!addressToMeta.has(a)) {
        addressToMeta.set(a, {
          walletId: d.walletId ?? null,
          addrType: d.addrType ?? 'D',
        });
      }
    }
    const allDepositAddrs = Array.from(addressToMeta.keys());
    if (!allDepositAddrs.length) {
      this.logger.log('[AlchemySync] No normalized deposit addresses.');
      return webhooks.map((w: any) => ({
        webhookId: w.id,
        alchemyId: w.alchemyId,
        name: w.name,
        addedToDashboard: 0,
        alreadyOnDashboard: 0,
        addedToLocal: 0,
        alreadyOnLocal: 0,
        dashboardTotalAfter: 0,
      }));
    }

    const summaries: Array<{
      webhookId: string;
      alchemyId: string;
      name: string;
      addedToDashboard: number;
      alreadyOnDashboard: number;
      addedToLocal: number;
      alreadyOnLocal: number;
      dashboardTotalAfter: number;
    }> = [];

    // Per‑webhook processing
    for (const wh of webhooks) {
      const webhookId = wh.id as string;

      // A) Fetch current addresses from dashboard
      let dashboardAddrs: string[] = [];
      try {
        const r = await this.alchemyHttpClient.getDashboardWebhookAddresses(
          wh.alchemyId ?? webhookId,
        );
        dashboardAddrs = this.pickDashboardAddresses(r).map((a) =>
          this.norm(a),
        );
      } catch (e) {
        this.logger.error(
          `[AlchemySync] Failed to fetch dashboard addresses for webhook=${
            wh.name
          } (${wh.alchemyId || webhookId}): ${(e as Error).message}`,
        );
        // Skip this webhook, but continue others
        summaries.push({
          webhookId,
          alchemyId: wh.alchemyId,
          name: wh.name,
          addedToDashboard: 0,
          alreadyOnDashboard: 0,
          addedToLocal: 0,
          alreadyOnLocal: 0,
          dashboardTotalAfter: 0,
        });
        continue;
      }

      const dashboardSet = new Set(dashboardAddrs);
      // B) Compute which deposit addresses are missing on dashboard
      const toAddRemote = allDepositAddrs.filter((a) => !dashboardSet.has(a));

      // C) Add missing deposit addresses to dashboard in chunks
      let addedToDashboard = 0;
      if (toAddRemote.length) {
        for (let i = 0; i < toAddRemote.length; i += dashboardChunkSize) {
          const batch = toAddRemote.slice(i, i + dashboardChunkSize);
          try {
            await this.alchemyHttpClient.addAndUpdateAddresses({
              webhook_id: wh.alchemyId ?? webhookId, // prefer alchemyId
              addresses_to_add: batch,
              addresses_to_remove: [], // no removals in this sync
            });
            addedToDashboard += batch.length;
          } catch (e) {
            this.logger.error(
              `[AlchemySync] PATCH update-webhook-addresses failed for webhook=${
                wh.name
              } (${wh.alchemyId || webhookId}) batch=${batch.length}: ${
                (e as Error).message
              }`,
            );
            // Continue with next batches; partial progress is okay
          }
        }
      }

      // D) Reconstitute the final remote set (what's on dashboard after sync)
      const finalDashboardSet = new Set(dashboardAddrs);
      for (const a of toAddRemote) finalDashboardSet.add(a);

      // E) Ensure local table mirrors the *final* dashboard set.
      // Load existing local rows for this webhook in chunks, to avoid huge IN lists
      const localExisting = new Set<string>();
      const allRemoteAddrs = Array.from(finalDashboardSet);
      for (let i = 0; i < allRemoteAddrs.length; i += inChunkSize) {
        const piece = allRemoteAddrs.slice(i, i + inChunkSize);
        const rows = await this.alchemyWbhAddrRepository.find({
          webhookId,
          address: In(piece),
        });
        for (const r of rows) localExisting.add(this.norm(r.address));
      }

      // Build objects to insert (only those on dashboard and not in local)
      const toInsertLocal: Array<Partial<AlchemyWebhookAddressEntity>> = [];
      for (const addr of allRemoteAddrs) {
        if (localExisting.has(addr)) continue;
        const meta = addressToMeta.get(addr) ?? {
          walletId: null,
          addrType: 'D',
        };
        toInsertLocal.push({
          webhookId,
          address: addr, // lowercase
          walletId: meta.walletId ?? null,
          addrType: meta.addrType ?? 'D',
          isActive: true,
        });
      }

      let addedToLocal = 0;
      if (toInsertLocal.length) {
        // Insert in chunks with OR IGNORE to respect uq_webhook_address
        for (let i = 0; i < toInsertLocal.length; i += insertChunkSize) {
          const batch = toInsertLocal.slice(i, i + insertChunkSize);
          await this.alchemyWbhAddrRepository
            .createQueryBuilder('awah')
            .insert()
            .into(AlchemyWebhookAddressEntity)
            .values(batch)
            .orIgnore()
            .execute();
        }
        addedToLocal = toInsertLocal.length;
      }

      const alreadyOnDashboard = dashboardSet.size;
      const alreadyOnLocal = localExisting.size;
      const dashboardTotalAfter = finalDashboardSet.size;

      this.logger.log(
        `[AlchemySync] webhook=${wh.name} (${wh.alchemyId || webhookId}) ` +
          `addedToDashboard=${addedToDashboard} alreadyOnDashboard=${alreadyOnDashboard} ` +
          `addedToLocal=${addedToLocal} alreadyOnLocal=${alreadyOnLocal} ` +
          `dashboardTotalAfter=${dashboardTotalAfter}`,
      );

      summaries.push({
        webhookId,
        alchemyId: wh.alchemyId,
        name: wh.name,
        addedToDashboard,
        alreadyOnDashboard,
        addedToLocal,
        alreadyOnLocal,
        dashboardTotalAfter,
      });
    }

    return summaries;
  }

  async saveWalletTx(options, manager?: EntityManager) {
    if (manager) {
      return await manager.save(WalletTxEntity, options);
    } else {
      return await this.walletTxRepository.save(options);
    }
  }

  async updateWalletTx(id: number, options) {
    return await this.walletTxRepository.update(id, options);
  }

  async findOneWalletTx(options) {
    return await this.walletTxRepository.findOne(options);
  }

  /**
   * DBC Fee 정보 조회
   * Pool의 Partner/Creator/Protocol Fee 및 DAMM Position Fee 정보 조회
   */
  async getDbcFeeInfo(
    poolAddress: string,
    dammPoolAddress?: string,
  ): Promise<GetDbcFeeInfoResponseDto | null> {
    try {
      const feeInfo = await this.walletHttpClient.getDbcFeeInfo(
        poolAddress,
        dammPoolAddress,
      );
      return feeInfo;
    } catch (error) {
      this.logger.error(
        `[wallet - getDbcFeeInfo] : {
        "input": {
          "poolAddress": "${poolAddress}",
          "dammPoolAddress": "${dammPoolAddress || 'auto-detect'}"
        },
        "error": "${error.message}"
      }`,
      );
      throw new BadRequestException(error.message);
    }
  }

  /**
   * DBC Claim Fee 트랜잭션 생성
   * DBC_PARTNER, DBC_CREATOR, DAMM_POSITION 타입별 수수료 청구 트랜잭션 생성
   */
  async createDbcClaimFeeTr(
    options: DbcClaimFeeTrDto,
  ): Promise<DbcClaimFeeTrResponseDto | null> {
    try {
      const claimFeeTr = await this.walletHttpClient.createDbcClaimFeeTr(
        options,
      );
      return claimFeeTr;
    } catch (error) {
      this.logger.error(
        `[wallet - createDbcClaimFeeTr] : {
        "input": "${JSON.stringify(options)}",
        "error": "${error.message}"
      }`,
      );
      throw new BadRequestException(error.message);
    }
  }

  // ============================================================
  // 아래 코드를 WalletService 클래스 끝부분에 추가
  // Location: src/modules/wallet/services/wallet.service.ts
  // ============================================================

  // ---- import 추가 ----
  // import {
  //   CreateDbcFeeVaultDto,
  //   CreateDbcFeeVaultResponseDto,
  //   DbcLazyClaimDto,
  //   DbcLazyClaimResponseDto,
  // } from '../dtos/request.dbc.fee.vault.dto';

  /**
   * DBC Fee Vault 생성
   * Pool 생성 후 수수료 분배를 위한 Vault 생성
   */
  async createDbcFeeVault(
    options: CreateDbcFeeVaultDto,
  ): Promise<CreateDbcFeeVaultResponseDto | null> {
    try {
      const result = await this.walletHttpClient.createDbcFeeVault(options);
      return result;
    } catch (error) {
      this.logger.error(
        `[wallet - createDbcFeeVault] : {
          "input": "${JSON.stringify(options)}",
          "error": "${error.message}"
        }`,
      );
      throw new BadRequestException(error.message);
    }
  }

  /**
   * DBC Lazy Claim (온디맨드 수수료 청구)
   *
   * Platform/Owner: 서버 실행 → executedTransactions
   * Creator: unsigned TX → unsignedTransactions (클라이언트 서명)
   */
  async createDbcLazyClaim(
    options: DbcLazyClaimDto,
  ): Promise<DbcLazyClaimResponseDto | null> {
    try {
      const result = await this.walletHttpClient.createDbcLazyClaim(options);
      return result;
    } catch (error) {
      this.logger.error(
        `[wallet - createDbcLazyClaim] : {
          "input": "${JSON.stringify(options)}",
          "error": "${error.message}"
        }`,
      );
      throw new BadRequestException(error.message);
    }
  }

  async createDbcBatchClaim(
    dto: RequestDbcBatchClaimDto,
  ): Promise<WalletBatchClaimResponse> {
    try {
      return await this.walletHttpClient.createDbcBatchClaim(dto);
    } catch (error) {
      this.logger.error(`[createDbcBatchClaim] Failed: ${error.message}`);
      throw new BadRequestException(error.message);
    }
  }

  async claimSol(dto: RequestClaimSolDto): Promise<ClaimSolResponseDto> {
    try {
      this.logger.log(
        `[claimSol] ${dto.amountSol} SOL → ${dto.targetAddress} (requestId=${
          dto.requestId || 'none'
        })`,
      );
      return await this.walletHttpClient.claimSol(dto);
    } catch (error) {
      this.logger.error(`[claimSol] Failed: ${error.message}`);
      throw new BadRequestException(`Fee claim failed: ${error.message}`);
    }
  }

  async findWalletsByAddresses(
    addresses: string[],
  ): Promise<WalletAddrEntity[]> {
    if (addresses.length === 0) return [];
    return this.repo.find({
      where: { address: In(addresses), addrType: 'U' },
      select: ['walletId', 'userId', 'address'],
    });
  }

  async verifyClaimRequest(params: {
    requestId: string;
    from: string;
    to: string;
    quantity: string;
  }): Promise<{
    status: 'SUCCESS' | 'FAIL';
    errorCode: string;
    data: string;
  }> {
    try {
      const result = await this.tradeService.verifyClaimRequest(params);

      if (result.verified) {
        return {
          status: 'SUCCESS',
          errorCode: '',
          data: 'verified',
        };
      }

      return {
        status: 'FAIL',
        errorCode: result.errorCode,
        data: result.detail,
      };
    } catch (error) {
      this.logger.error(`[verifyClaimRequest] Failed: ${error.message}`);
      return {
        status: 'FAIL',
        errorCode: 'INTERNAL_ERROR',
        data: error.message,
      };
    }
  }

  async mintIdolRegistry(options: {
    name: string;
    slug: string;
    tokenMint: string;
    tokenSymbol: string;
    poolAddress: string;
    creatorWallet: string;
    imageUrl?: string;
  }) {
    try {
      return await this.walletHttpClient.mintIdolRegistry(options);
    } catch (error) {
      this.logger.error(`[mintIdolRegistry] Failed: ${error.message}`);
      throw new BadRequestException(error.message);
    }
  }

  async createAcpAgent(options: Record<string, any>) {
    try {
      return await this.walletHttpClient.createAcpAgent(options);
    } catch (error) {
      this.logger.error(`[createAcpAgent] Failed: ${error.message}`);
      throw new BadRequestException(error.message);
    }
  }

  async createAcpAgentTokenLinkTr(options: Record<string, any>) {
    try {
      return await this.walletHttpClient.createAcpAgentTokenLinkTr(options);
    } catch (error) {
      this.logger.error(`[createAcpAgentTokenLinkTr] Failed: ${error.message}`);
      throw new BadRequestException(error.message);
    }
  }

  async getAcpTokenAgentBinding(tokenMint: string, agentAsset: string) {
    try {
      return await this.walletHttpClient.getAcpTokenAgentBinding(
        tokenMint,
        agentAsset,
      );
    } catch (error) {
      this.logger.error(`[getAcpTokenAgentBinding] Failed: ${error.message}`);
      throw new BadRequestException(error.message);
    }
  }

  async createAcpEscrowInitializeConfigTr(options: Record<string, any>) {
    try {
      return await this.walletHttpClient.createAcpEscrowInitializeConfigTr(
        options,
      );
    } catch (error) {
      this.logger.error(
        `[createAcpEscrowInitializeConfigTr] Failed: ${error.message}`,
      );
      throw new BadRequestException(error.message);
    }
  }

  async createAcpEscrowCreateJobTr(options: Record<string, any>) {
    try {
      return await this.walletHttpClient.createAcpEscrowCreateJobTr(options);
    } catch (error) {
      this.logger.error(`[createAcpEscrowCreateJobTr] Failed: ${error.message}`);
      throw new BadRequestException(error.message);
    }
  }

  async createAcpEscrowFundJobTr(options: Record<string, any>) {
    try {
      return await this.walletHttpClient.createAcpEscrowFundJobTr(options);
    } catch (error) {
      this.logger.error(`[createAcpEscrowFundJobTr] Failed: ${error.message}`);
      throw new BadRequestException(error.message);
    }
  }

  async getAcpEscrowJob(jobId: string) {
    try {
      return await this.walletHttpClient.getAcpEscrowJob(jobId);
    } catch (error) {
      this.logger.error(`[getAcpEscrowJob] Failed: ${error.message}`);
      throw new BadRequestException(error.message);
    }
  }

  async createAcpEscrowSubmitResultTr(options: Record<string, any>) {
    try {
      return await this.walletHttpClient.createAcpEscrowSubmitResultTr(options);
    } catch (error) {
      this.logger.error(
        `[createAcpEscrowSubmitResultTr] Failed: ${error.message}`,
      );
      throw new BadRequestException(error.message);
    }
  }

  async createAcpEscrowApproveJobTr(options: Record<string, any>) {
    try {
      return await this.walletHttpClient.createAcpEscrowApproveJobTr(options);
    } catch (error) {
      this.logger.error(`[createAcpEscrowApproveJobTr] Failed: ${error.message}`);
      throw new BadRequestException(error.message);
    }
  }

  async createAcpEscrowRejectJobTr(options: Record<string, any>) {
    try {
      return await this.walletHttpClient.createAcpEscrowRejectJobTr(options);
    } catch (error) {
      this.logger.error(`[createAcpEscrowRejectJobTr] Failed: ${error.message}`);
      throw new BadRequestException(error.message);
    }
  }

  async createAcpEscrowCancelExpiredJobTr(options: Record<string, any>) {
    try {
      return await this.walletHttpClient.createAcpEscrowCancelExpiredJobTr(
        options,
      );
    } catch (error) {
      this.logger.error(
        `[createAcpEscrowCancelExpiredJobTr] Failed: ${error.message}`,
      );
      throw new BadRequestException(error.message);
    }
  }

  async createAcpBurnTokenTr(options: Record<string, any>) {
    try {
      return await this.walletHttpClient.createAcpBurnTokenTr(options);
    } catch (error) {
      this.logger.error(`[createAcpBurnTokenTr] Failed: ${error.message}`);
      throw new BadRequestException(error.message);
    }
  }

  async executeAcpBuybackBurn(options: Record<string, any>) {
    try {
      return await this.walletHttpClient.executeAcpBuybackBurn(options);
    } catch (error) {
      this.logger.error(`[executeAcpBuybackBurn] Failed: ${error.message}`);
      throw new BadRequestException(error.message);
    }
  }

  async getAcpTxReceipt(txHash: string) {
    try {
      return await this.walletHttpClient.getAcpTxReceipt(txHash);
    } catch (error) {
      this.logger.error(`[getAcpTxReceipt] Failed: ${error.message}`);
      throw new BadRequestException(error.message);
    }
  }

  async getAcpUsdcBalance(walletAddress: string) {
    try {
      return await this.walletHttpClient.getAcpUsdcBalance(walletAddress);
    } catch (error) {
      this.logger.error(`[getAcpUsdcBalance] Failed: ${error.message}`);
      throw new BadRequestException(error.message);
    }
  }
}
