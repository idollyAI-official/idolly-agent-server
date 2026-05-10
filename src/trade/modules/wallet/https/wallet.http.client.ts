import { HttpService } from '@nestjs/axios';
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { exceptions } from '@src/common/exceptions/exception.config';
import { RequestTransferTrDto } from '../dtos/request.transfer.tr.dto';
import { RequestSendSignTrDto } from '../dtos/request.send.sign.tr.dto';
import { RequestTokenInfo } from '../dtos/requset.token.info.dto';
import { RequestTransferFeeTrDto } from '../dtos/request.transfer.fee.tr.dto';
import { RequestDbcHoldersDto } from '../dtos/request.token.holder.dto';
import { RequestDbcTradeHistDto } from '../dtos/request.trade.hist.dto';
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

@Injectable()
export class WalletHttpClient {
  constructor(
    private readonly httpService: HttpService,
    @Inject(Logger)
    private readonly logger = new Logger(WalletHttpClient.name),
  ) {}

  /**
   * 🆕 배치 토큰 메트릭스 조회
   * POST /v1/wallet/batch-metrics
   *
   * Explorer 목록에서 실시간 가격/진행률 데이터 조회용
   */
  async getBatchTokenMetrics(
    options: RequestBatchTokenMetricsDto,
  ): Promise<BatchTokenMetricsResponse | null> {
    let response;

    try {
      response = await this.httpService.axiosRef.post(
        // `http://localhost:8000/v1/wallets/dbc/metrics/batch`,
        `${process.env.WALLET_API_URL}/v1/wallets/dbc/metrics/batch`,
        options,
      );
    } catch (error) {
      this.logger.error(`Failed to get batch token metrics: ${error.message}`);
      throw exceptions.Wallet.FailedGetBatchTokenMetrics;
    }

    try {
      const dto = response.data || null;

      if (!dto) {
        return null;
      }

      // 직접 응답 반환 (status 체크 없이)
      // GetBatchTokenMetricsService는 Result wrapper 없이 직접 응답
      if (dto.timestamp !== undefined && dto.tokens !== undefined) {
        return dto as BatchTokenMetricsResponse;
      }

      // status wrapper가 있는 경우
      if (dto.status === 'SUCCESS') {
        return dto.data as BatchTokenMetricsResponse;
      }

      throw exceptions.Wallet.FailedGetBatchTokenMetrics;
    } catch (error) {
      this.logger.error('error', error);
      throw new BadRequestException(error.message);
    }
  }

  /**
   * DBC 트랜잭션 결과 조회
   * POST /v1/wallets/dbc/tx/result
   */
  async getDbcTxResult(options: RequestDbcTxResultDto) {
    let response;

    try {
      response = await this.httpService.axiosRef.post(
        // `http://localhost:8000/v1/wallets/dbc/tx/result`,
        `${process.env.WALLET_API_URL}/v1/wallets/dbc/tx/result`,
        options,
      );
    } catch (error) {
      this.logger.error(`Failed to get DBC TX result: ${error.message}`);
      throw exceptions.Wallet.FailedGetTxResult;
    }

    try {
      const dto = response.data || null;

      if (!dto) {
        return null;
      }

      if (dto.status !== 'SUCCESS') {
        throw exceptions.Wallet.FailedGetTxResult;
      } else {
        return dto.data;
      }
    } catch (error) {
      this.logger.error('error', error);
      throw new BadRequestException(error.message);
    }
  }

  async createDbcSmartBuyTr(options: RequestDbcSmartBuyTrDto) {
    let response;

    try {
      response = await this.httpService.axiosRef.post(
        // `http://localhost:8000/v1/wallets/dbc/smart-buy/tr`,
        `${process.env.WALLET_API_URL}/v1/wallets/dbc/smart-buy/tr`,
        options,
      );
    } catch (error) {
      this.logger.error(`Failed to create SmartBuy TR: ${error.message}`);
      throw exceptions.Wallet.FailedCreateSmartBuyTr;
    }

    try {
      const dto = response.data || null;

      if (!dto) {
        return null;
      }

      if (dto.status !== 'SUCCESS') {
        throw exceptions.Wallet.FailedCreateSmartBuyTr;
      } else {
        return dto.data;
      }
    } catch (error) {
      this.logger.error('error', error);
      throw new BadRequestException(error.message);
    }
  }

  async createDbcSmartSellTr(options: RequestDbcSmartSellTrDto) {
    let response;

    try {
      response = await this.httpService.axiosRef.post(
        // `http://localhost:8000/v1/wallets/dbc/smart-sell/tr`,
        `${process.env.WALLET_API_URL}/v1/wallets/dbc/smart-sell/tr`,
        options,
      );
    } catch (error) {
      this.logger.error(`Failed to create SmartSell TR: ${error.message}`);
      throw exceptions.Wallet.FailedCreateSmartSellTr;
    }

    try {
      const dto = response.data || null;

      if (!dto) {
        return null;
      }

      if (dto.status !== 'SUCCESS') {
        throw exceptions.Wallet.FailedCreateSmartSellTr;
      } else {
        return dto.data;
      }
    } catch (error) {
      this.logger.error('error', error);
      throw new BadRequestException(error.message);
    }
  }

  async createDbcPoolTr(options: RequestDbcCreatePoolTrDto) {
    let response;

    try {
      response = await this.httpService.axiosRef.post(
        // `http://localhost:8000/v1/wallets/dbc/pool/tr`,
        `${process.env.WALLET_API_URL}/v1/wallets/dbc/pool/tr`,
        options,
      );
    } catch (error) {
      this.logger.error(`Failed to create DBC pool TR: ${error.message}`);
      throw exceptions.Wallet.FailedCreatePoolTr;
    }

    try {
      const dto = response.data || null;

      if (!dto) {
        return null;
      }

      if (dto.status !== 'SUCCESS') {
        throw exceptions.Wallet.FailedCreatePoolTr;
      } else {
        return dto.data;
      }
    } catch (error) {
      this.logger.error('error', error);
      throw new BadRequestException(error.message);
    }
  }

  async getTokenHolder(options: RequestDbcHoldersDto) {
    let response;

    const { tokenMint, dbcPoolAddress } = options;

    try {
      response = await this.httpService.axiosRef.get(
        // `http://localhost:8000/v1/wallets/dbc/holders`,
        `${process.env.WALLET_API_URL}/v1/wallets/dbc/holders`,
        {
          params: {
            tokenMint,
            dbcPoolAddress,
          },
        },
      );
    } catch (error) {
      this.logger.error(`Failed to get token holders: ${error.message}`);
      throw exceptions.Wallet.FailedGetTokenHolder;
    }

    try {
      const dto = response.data || null;

      if (!dto) {
        return null;
      }

      if (dto.status !== 'SUCCESS') {
        throw exceptions.Wallet.FailedGetTokenHolder;
      } else {
        return dto.data;
      }
    } catch (error) {
      this.logger.error('error', error);
      throw new BadRequestException(error.message);
    }
  }

  async getTradeHist(options: RequestDbcTradeHistDto) {
    let response;

    const { tokenMint, dbcPoolAddress } = options;

    try {
      response = await this.httpService.axiosRef.get(
        // `http://localhost:8000/v1/wallets/dbc/trade/hist`,
        `${process.env.WALLET_API_URL}/v1/wallets/dbc/trade/hist`,
        {
          params: {
            tokenMint,
            dbcPoolAddress,
          },
        },
      );
    } catch (error) {
      this.logger.error(`Failed to get trade history: ${error.message}`);
      throw exceptions.Wallet.FailedGetTradeHist;
    }

    try {
      const dto = response.data || null;

      if (!dto) {
        return null;
      }

      if (dto.status !== 'SUCCESS') {
        throw exceptions.Wallet.FailedGetTradeHist;
      } else {
        return dto.data;
      }
    } catch (error) {
      this.logger.error('error', error);
      throw new BadRequestException(error.message);
    }
  }

  async getTokenInfo(options: RequestTokenInfo) {
    let response;

    try {
      response = await this.httpService.axiosRef.post(
        // `http://localhost:8000/v1/wallets/token/info`,
        `${process.env.WALLET_API_URL}/v1/wallets/token/info`,
        { tokenAddress: options.tokenAddress, network: options.network },
      );
    } catch (error) {
      throw exceptions.Wallet.FailedGetTokenInfo;
    }

    try {
      const dto = response.data || null;

      if (!dto) {
        return null;
      }

      if (dto.status !== 'SUCCESS') {
        throw exceptions.Wallet.FailedGetTokenInfo;
      } else {
        return dto.data;
      }
    } catch (error) {
      this.logger.error('error', error);
      throw new BadRequestException(error.message);
    }
  }

  async createTransferTR(options: RequestTransferTrDto) {
    let response;

    const { tId, network, from, to, tokenAddress, quantity } = options;

    try {
      response = await this.httpService.axiosRef.post(
        // `http://localhost:8000/v1/wallets/fee/tr`,
        `${process.env.WALLET_API_URL}/v1/wallets/tr`,
        {
          tId: tId,
          network: network,
          from: from,
          to: to,
          tokenAddress: tokenAddress,
          quantity: quantity,
        },
      );
    } catch (error) {
      throw exceptions.Wallet.FailedGetTransferTr;
    }

    try {
      const dto = response.data || null;

      if (!dto) {
        return null;
      }

      if (dto.status !== 'SUCCESS') {
        throw exceptions.Wallet.FailedGetTransferTr;
      } else {
        return dto.data;
      }
    } catch (error) {
      this.logger.error('error', error);
      throw new BadRequestException(error.message);
    }
  }

  async createTransferFeeTR(options: RequestTransferFeeTrDto) {
    let response;

    const {
      tId,
      network,
      from,
      to,
      tokenAddress,
      fee,
      quantity,
      useExternalPayer,
    } = options;

    try {
      response = await this.httpService.axiosRef.post(
        // `http://localhost:8000/v1/wallets/fee/tr`,
        `${process.env.WALLET_API_URL}/v1/wallets/fee/tr`,
        {
          tId: tId,
          network: network,
          from: from,
          to: to,
          tokenAddress: tokenAddress,
          fee: fee,
          quantity: quantity,
          useExternalPayer: useExternalPayer,
        },
      );
    } catch (error) {
      throw exceptions.Wallet.FailedGetTransferTr;
    }

    try {
      const dto = response.data || null;

      if (!dto) {
        return null;
      }

      if (dto.status !== 'SUCCESS') {
        throw exceptions.Wallet.FailedGetTransferTr;
      } else {
        return dto.data;
      }
    } catch (error) {
      this.logger.error('error', error);
      throw new BadRequestException(error.message);
    }
  }

  async sendTransferTR(options: RequestSendSignTrDto) {
    let response;

    const { tId, rawTransaction, network, reqType, feePayer } = options;

    try {
      response = await this.httpService.axiosRef.post(
        // `http://localhost:8000/v1/wallets/send/tr`,
        `${process.env.WALLET_API_URL}/v1/wallets/send/tr`,
        {
          tId: tId,
          rawTransaction: rawTransaction,
          network: network,
          reqType: reqType,
          feePayer: feePayer,
        },
      );
    } catch (error) {
      throw exceptions.Wallet.FailedSendSignTx;
    }

    try {
      const dto = response.data || null;

      if (!dto) {
        return null;
      }

      if (dto.status !== 'SUCCESS') {
        throw exceptions.Wallet.FailedGetTransferTr;
      } else {
        return dto.data;
      }
    } catch (error) {
      this.logger.error('error', error);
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
    let response;

    try {
      response = await this.httpService.axiosRef.post(
        `${process.env.WALLET_API_URL}/v1/wallets/mint/cnfts`,
        { network, rarity, address, images, type },
      );
    } catch (error) {
      throw exceptions.Wallet.FailedMintCnfts;
    }

    try {
      const dto = response.data || null;

      if (!dto) {
        return null;
      }

      if (dto.status !== 'SUCCESS') {
        throw exceptions.Wallet.FailedMintCnftsExternal;
      } else {
        return dto.data;
      }
    } catch (error) {
      this.logger.error('error', error);
      throw new BadRequestException(error.message);
    }
  }

  async getSolBalance(address: string, asset: string) {
    let response;

    try {
      response = await this.httpService.axiosRef.post(
        `${process.env.WALLET_API_URL}/v1/wallets/balance/sol`,
        { asset, address },
      );
    } catch (error) {
      throw exceptions.Wallet.FailedGetBalance;
    }

    try {
      const dto = response.data || null;

      if (!dto) {
        return null;
      }

      if (dto.status !== 'SUCCESS') {
        throw exceptions.Wallet.FailedGetBalance;
      } else {
        return dto.data;
      }
    } catch (error) {
      this.logger.error('error', error);
      throw new BadRequestException(error.message);
    }
  }

  async getWalletBalance(address: string, asset: string, network: string) {
    let response;

    try {
      response = await this.httpService.axiosRef.post(
        `${process.env.WALLET_API_URL}/v1/wallets/balance`,
        { asset, address, network },
      );
    } catch (error) {
      throw exceptions.Wallet.FailedGetBalance;
    }

    try {
      const dto = response.data || null;

      if (!dto) {
        return null;
      }

      if (dto.status !== 'SUCCESS') {
        throw exceptions.Wallet.FailedGetBalance;
      } else {
        return dto.data;
      }
    } catch (error) {
      this.logger.error('error', error);
      throw new BadRequestException(error.message);
    }
  }

  async getWalletsAggregate(asset: string, address: string[], network: string) {
    let response;

    this.logger.log(
      `asset: ${asset}, address : ${address}, network: ${network}`,
    );

    try {
      response = await this.httpService.axiosRef.post(
        `${process.env.WALLET_API_URL}/v1/wallets/aggregate`,
        { asset, address, network },
      );
    } catch (error) {
      throw exceptions.Wallet.WalletBalanceExternalError;
    }

    try {
      const dto = response.data || null;

      if (!dto) {
        return null;
      }

      if (dto.status !== 'SUCCESS') {
        throw exceptions.Wallet.FailedGetwalletAggregate;
      } else {
        return dto.data;
      }
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  /**
   * DBC Fee 정보 조회
   * GET /v1/wallets/dbc/fees/:poolAddress
   */
  async getDbcFeeInfo(
    poolAddress: string,
    dammPoolAddress?: string,
  ): Promise<GetDbcFeeInfoResponseDto | null> {
    let response;

    try {
      response = await this.httpService.axiosRef.get(
        `${process.env.WALLET_API_URL}/v1/wallets/dbc/fees/${poolAddress}`,
        {
          params: dammPoolAddress ? { dammPoolAddress } : undefined,
        },
      );
    } catch (error) {
      this.logger.error(`Failed to get DBC fee info: ${error.message}`);
      throw exceptions.Wallet.FailedGetFeeInfo;
    }

    try {
      const dto = response.data || null;

      if (!dto) {
        return null;
      }

      // 직접 응답 반환 (status 체크 없이)
      if (dto.poolAddress !== undefined) {
        return dto as GetDbcFeeInfoResponseDto;
      }

      // status wrapper가 있는 경우
      if (dto.status === 'SUCCESS') {
        return dto.data as GetDbcFeeInfoResponseDto;
      }

      throw exceptions.Wallet.FailedGetFeeInfo;
    } catch (error) {
      this.logger.error('error', error);
      throw new BadRequestException(error.message);
    }
  }

  /**
   * DBC Claim Fee 트랜잭션 생성
   * POST /v1/wallets/dbc/claim/fee/tr
   */
  async createDbcClaimFeeTr(
    options: DbcClaimFeeTrDto,
  ): Promise<DbcClaimFeeTrResponseDto | null> {
    let response;

    try {
      response = await this.httpService.axiosRef.post(
        `${process.env.WALLET_API_URL}/v1/wallets/dbc/claim/fee/tr`,
        options,
      );
    } catch (error) {
      this.logger.error(`Failed to create DBC claim fee TR: ${error.message}`);
      throw exceptions.Wallet.FailedCreateClaimFeeTr;
    }

    try {
      const dto = response.data || null;

      if (!dto) {
        return null;
      }

      // 직접 응답 반환 (status 체크 없이)
      if (dto.success !== undefined && dto.transaction !== undefined) {
        return dto as DbcClaimFeeTrResponseDto;
      }

      // status wrapper가 있는 경우
      if (dto.status === 'SUCCESS') {
        return dto.data as DbcClaimFeeTrResponseDto;
      }

      throw exceptions.Wallet.FailedCreateClaimFeeTr;
    } catch (error) {
      this.logger.error('error', error);
      throw new BadRequestException(error.message);
    }
  }

  async createDbcFeeVault(
    options: CreateDbcFeeVaultDto,
  ): Promise<CreateDbcFeeVaultResponseDto | null> {
    let response;

    try {
      response = await this.httpService.axiosRef.post(
        `${process.env.WALLET_API_URL}/v1/wallets/dbc/fee-vault`,
        options,
      );
    } catch (error) {
      this.logger.error(`Failed to create DBC fee vault: ${error.message}`);
      throw exceptions.Wallet.FailedCreateFeeVault;
    }

    try {
      const dto = response.data || null;

      if (!dto) {
        return null;
      }

      if (dto.status === 'SUCCESS') {
        return dto.data as CreateDbcFeeVaultResponseDto;
      }

      // 직접 응답 (status wrapper 없는 경우)
      if (dto.success !== undefined && dto.vaultAddress !== undefined) {
        return dto as CreateDbcFeeVaultResponseDto;
      }

      throw exceptions.Wallet.FailedCreateFeeVault;
    } catch (error) {
      this.logger.error('error', error);
      throw new BadRequestException(error.message);
    }
  }

  /**
   * DBC Lazy Claim (온디맨드 수수료 청구)
   * POST /v1/wallets/dbc/lazy-claim
   *
   * Role별 동작:
   * - platform/owner: 서버 서명 → executedTransactions 반환
   * - creator: unsigned TX → unsignedTransactions 반환 (클라이언트 서명 필요)
   *
   * DBC Claim Path: ① claimPartnerTradingFee2 → ② fundFeeVault → ③ claimUserFee
   * DAMM Claim Path (Platform/Owner): ① claimPositionFee2 → ② fundFeeVault → ③ claimUserFee
   * DAMM Claim Path (Creator): ⚡ claimPositionFee2 직접 (Vault 없음)
   */
  async createDbcLazyClaim(
    options: DbcLazyClaimDto,
  ): Promise<DbcLazyClaimResponseDto | null> {
    let response;

    try {
      response = await this.httpService.axiosRef.post(
        `${process.env.WALLET_API_URL}/v1/wallets/dbc/lazy-claim`,
        options,
      );
    } catch (error) {
      this.logger.error(`Failed to create DBC lazy claim: ${error.message}`);
      throw exceptions.Wallet.FailedCreateLazyClaim;
    }

    try {
      const dto = response.data || null;

      if (!dto) {
        return null;
      }

      if (dto.status === 'SUCCESS') {
        return dto.data as DbcLazyClaimResponseDto;
      }

      // 직접 응답 (status wrapper 없는 경우)
      if (dto.success !== undefined && dto.claimSource !== undefined) {
        return dto as DbcLazyClaimResponseDto;
      }

      throw exceptions.Wallet.FailedCreateLazyClaim;
    } catch (error) {
      this.logger.error('error', error);
      throw new BadRequestException(error.message);
    }
  }

  async createDbcBatchClaim(
    dto: RequestDbcBatchClaimDto,
  ): Promise<WalletBatchClaimResponse> {
    try {
      this.logger.log(
        `[createDbcBatchClaim] ${dto.claimRole} | ${dto.claimSource} | ${dto.pools.length} pools`,
      );

      const response = await this.httpService.axiosRef.post(
        `${process.env.WALLET_API_URL}/v1/wallets/dbc/lazy-claim/batch`,
        dto,
      );

      const data = response.data?.data || response.data;

      this.logger.log(
        `[createDbcBatchClaim] Result: ${data.successCount} success, ${data.failedCount} failed` +
          (data.bundledTransactions
            ? `, ${data.bundledTransactions.length} bundled TX(s)`
            : ''),
      );

      return data;
    } catch (error) {
      const errMsg =
        error.response?.data?.message || error.message || 'Unknown error';
      this.logger.error(`[createDbcBatchClaim] Failed: ${errMsg}`);
      throw error;
    }
  }

  async claimSol(dto: RequestClaimSolDto): Promise<ClaimSolResponseDto> {
    let response;

    try {
      response = await this.httpService.axiosRef.post(
        `${process.env.WALLET_API_URL}/v1/wallets/dbc/claim/sol`,
        dto,
      );
    } catch (error) {
      this.logger.error(`Failed to claim SOL: ${error.message}`);
      throw new BadRequestException(
        `Fee claim SOL transfer failed: ${
          error.response?.data?.message || error.message
        }`,
      );
    }

    try {
      const data = response.data || null;
      if (!data) return null;

      // SuccessInterceptor wrapper
      if (data.status === 'SUCCESS') {
        return data.data as ClaimSolResponseDto;
      }

      // 직접 응답
      if (data.success !== undefined) {
        return data as ClaimSolResponseDto;
      }

      throw new BadRequestException('Unexpected response from claim-sol');
    } catch (error) {
      this.logger.error('claimSol parse error', error);
      throw new BadRequestException(error.message);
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
    let response;

    try {
      response = await this.httpService.axiosRef.post(
        `${process.env.WALLET_API_URL}/v1/wallets/mint-idol-registry`,
        options,
        { timeout: 60000 }, // 60초 (Irys + 온체인 트랜잭션 포함)
      );
    } catch (error) {
      this.logger.error(`Failed to mint idol registry: ${error.message}`);
      throw new BadRequestException(
        `Mint idol registry failed: ${
          error.response?.data?.message || error.message
        }`,
      );
    }

    try {
      const dto = response.data || null;
      if (!dto) return null;

      if (dto.status === 'SUCCESS') return dto.data;
      if (dto.nftAddress) return dto; // 직접 응답

      throw new BadRequestException('Unexpected mint-idol-registry response');
    } catch (error) {
      this.logger.error('mintIdolRegistry parse error', error);
      throw new BadRequestException(error.message);
    }
  }

  async createAcpAgent(options: Record<string, any>) {
    return this.postAcpWallet('/v1/wallets/acp/agents/create', options, 60000);
  }

  async createAcpAgentTokenLinkTr(options: Record<string, any>) {
    return this.postAcpWallet('/v1/wallets/acp/agents/link-token-tr', options);
  }

  async getAcpTokenAgentBinding(tokenMint: string, agentAsset: string) {
    let response;

    try {
      response = await this.httpService.axiosRef.get(
        `${process.env.WALLET_API_URL}/v1/wallets/acp/tokens/${encodeURIComponent(
          tokenMint,
        )}/agent-binding?agentAsset=${encodeURIComponent(agentAsset)}`,
        { timeout: 30000 },
      );
    } catch (error) {
      this.logger.error(`ACP token agent binding lookup failed: ${error.message}`);
      throw new BadRequestException(
        `ACP token agent binding lookup failed: ${
          error.response?.data?.message || error.message
        }`,
      );
    }

    const dto = response.data || null;
    if (!dto) return null;
    if (dto.status === 'SUCCESS') return dto.data;
    return dto;
  }

  async createAcpEscrowInitializeConfigTr(options: Record<string, any>) {
    return this.postAcpWallet(
      '/v1/wallets/acp/escrow/initialize-config-tr',
      options,
    );
  }

  async createAcpEscrowCreateJobTr(options: Record<string, any>) {
    return this.postAcpWallet('/v1/wallets/acp/escrow/create-job-tr', options);
  }

  async createAcpEscrowFundJobTr(options: Record<string, any>) {
    return this.postAcpWallet('/v1/wallets/acp/escrow/fund-job-tr', options);
  }

  async getAcpEscrowJob(jobId: string) {
    let response;

    try {
      response = await this.httpService.axiosRef.get(
        `${process.env.WALLET_API_URL}/v1/wallets/acp/escrow/jobs/${encodeURIComponent(
          jobId,
        )}`,
        { timeout: 30000 },
      );
    } catch (error) {
      this.logger.error(`ACP escrow job lookup failed: ${error.message}`);
      throw new BadRequestException(
        `ACP escrow job lookup failed: ${
          error.response?.data?.message || error.message
        }`,
      );
    }

    const dto = response.data || null;
    if (!dto) return null;
    if (dto.status === 'SUCCESS') return dto.data;
    return dto;
  }

  async createAcpEscrowSubmitResultTr(options: Record<string, any>) {
    return this.postAcpWallet(
      '/v1/wallets/acp/escrow/submit-result-tr',
      options,
    );
  }

  async createAcpEscrowApproveJobTr(options: Record<string, any>) {
    return this.postAcpWallet('/v1/wallets/acp/escrow/approve-job-tr', options);
  }

  async createAcpEscrowRejectJobTr(options: Record<string, any>) {
    return this.postAcpWallet('/v1/wallets/acp/escrow/reject-job-tr', options);
  }

  async createAcpEscrowCancelExpiredJobTr(options: Record<string, any>) {
    return this.postAcpWallet(
      '/v1/wallets/acp/escrow/cancel-expired-job-tr',
      options,
    );
  }

  async createAcpBurnTokenTr(options: Record<string, any>) {
    return this.postAcpWallet(
      '/v1/wallets/acp/buyback-burn/burn-token-tr',
      options,
    );
  }

  async executeAcpBuybackBurn(options: Record<string, any>) {
    return this.postAcpWallet(
      '/v1/wallets/acp/buyback-burn/execute',
      options,
      180000,
    );
  }

  async getAcpUsdcBalance(walletAddress: string) {
    let response;

    try {
      response = await this.httpService.axiosRef.get(
        `${process.env.WALLET_API_URL}/v1/wallets/acp/usdc/balance/${walletAddress}`,
        { timeout: 30000 },
      );
    } catch (error) {
      this.logger.error(`ACP wallet USDC balance failed: ${error.message}`);
      throw new BadRequestException(
        `ACP wallet USDC balance failed: ${
          error.response?.data?.message || error.message
        }`,
      );
    }

    const dto = response.data || null;
    if (!dto) return null;
    if (dto.status === 'SUCCESS') return dto.data;
    return dto;
  }

  async getAcpTxReceipt(txHash: string) {
    let response;

    try {
      response = await this.httpService.axiosRef.get(
        `${process.env.WALLET_API_URL}/v1/wallets/acp/tx/${txHash}`,
        { timeout: 30000 },
      );
    } catch (error) {
      this.logger.error(`ACP wallet tx receipt failed: ${error.message}`);
      throw new BadRequestException(
        `ACP wallet tx receipt failed: ${
          error.response?.data?.message || error.message
        }`,
      );
    }

    const dto = response.data || null;
    if (!dto) return null;
    if (dto.status === 'SUCCESS') return dto.data;
    return dto;
  }

  private async postAcpWallet(path: string, options: Record<string, any>, timeout = 30000) {
    let response;

    try {
      response = await this.httpService.axiosRef.post(
        `${process.env.WALLET_API_URL}${path}`,
        options,
        { timeout },
      );
    } catch (error) {
      this.logger.error(`ACP wallet call failed ${path}: ${error.message}`);
      throw new BadRequestException(
        `ACP wallet call failed: ${error.response?.data?.message || error.message}`,
      );
    }

    const dto = response.data || null;
    if (!dto) return null;
    if (dto.status === 'SUCCESS') return dto.data;
    return dto;
  }
}
