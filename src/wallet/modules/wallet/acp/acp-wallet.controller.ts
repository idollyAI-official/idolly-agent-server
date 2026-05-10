import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseInterceptors,
} from "@nestjs/common";
import { SuccessInterceptor } from "@src/common/interceptors/success.interceptor";
import { routesV1 } from "@src/configs/app.routes";
import {
  AcpBurnTokenTrDto,
  AcpCreateAgentDto,
  AcpEscrowInitializeConfigTrDto,
  AcpEscrowActionTrDto,
  AcpEscrowCreateJobTrDto,
  AcpExecuteBuybackBurnDto,
  AcpEscrowReleaseTrDto,
  AcpEscrowSetPauseTrDto,
  AcpEscrowSubmitResultTrDto,
  AcpEscrowUpdateFeePolicyTrDto,
  AcpLinkTokenTrDto,
} from "./acp-wallet.dto";
import { AcpWalletService } from "./acp-wallet.service";

@Controller(routesV1.version)
@UseInterceptors(SuccessInterceptor)
export class AcpWalletController {
  constructor(private readonly acpWalletService: AcpWalletService) {}

  @Post(routesV1.wallet.acpCreateAgent)
  async createAgent(@Body() body: AcpCreateAgentDto) {
    return this.acpWalletService.createAgent(body);
  }

  @Get(routesV1.wallet.acpGetAgent)
  async getAgent(@Param("agentAsset") agentAsset: string) {
    return this.acpWalletService.getAgentIdentity(agentAsset);
  }

  @Post(routesV1.wallet.acpLinkTokenTr)
  async linkTokenTr(@Body() body: AcpLinkTokenTrDto) {
    return this.acpWalletService.createLinkTokenTransaction(body);
  }

  @Get(routesV1.wallet.acpGetTokenAgentBinding)
  async getTokenAgentBinding(
    @Param("tokenMint") tokenMint: string,
    @Query("agentAsset") agentAsset?: string
  ) {
    return this.acpWalletService.getTokenAgentBinding(tokenMint, agentAsset);
  }

  @Post(routesV1.wallet.acpInitializeEscrowConfigTr)
  async initializeEscrowConfigTr(@Body() body: AcpEscrowInitializeConfigTrDto) {
    return this.acpWalletService.createEscrowInitializeConfigTransaction(body);
  }

  @Post(routesV1.wallet.acpUpdateEscrowFeePolicyTr)
  async updateEscrowFeePolicyTr(
    @Body() body: AcpEscrowUpdateFeePolicyTrDto
  ) {
    return this.acpWalletService.createEscrowUpdateFeePolicyTransaction(body);
  }

  @Post(routesV1.wallet.acpSetEscrowPauseTr)
  async setEscrowPauseTr(@Body() body: AcpEscrowSetPauseTrDto) {
    return this.acpWalletService.createEscrowSetPauseTransaction(body);
  }

  @Post(routesV1.wallet.acpCreateEscrowJobTr)
  async createEscrowJobTr(@Body() body: AcpEscrowCreateJobTrDto) {
    return this.acpWalletService.createEscrowJobTransaction(body);
  }

  @Post(routesV1.wallet.acpFundEscrowJobTr)
  async fundEscrowJobTr(@Body() body: AcpEscrowActionTrDto) {
    return this.acpWalletService.createEscrowFundTransaction(body);
  }

  @Post(routesV1.wallet.acpSubmitEscrowResultTr)
  async submitEscrowResultTr(@Body() body: AcpEscrowSubmitResultTrDto) {
    return this.acpWalletService.createEscrowSubmitResultTransaction(body);
  }

  @Post(routesV1.wallet.acpApproveEscrowJobTr)
  async approveEscrowJobTr(@Body() body: AcpEscrowReleaseTrDto) {
    return this.acpWalletService.createEscrowApproveTransaction(body);
  }

  @Post(routesV1.wallet.acpRejectEscrowJobTr)
  async rejectEscrowJobTr(@Body() body: AcpEscrowActionTrDto) {
    return this.acpWalletService.createEscrowRejectTransaction(body);
  }

  @Post(routesV1.wallet.acpCancelExpiredEscrowJobTr)
  async cancelExpiredEscrowJobTr(@Body() body: AcpEscrowActionTrDto) {
    return this.acpWalletService.createEscrowCancelExpiredTransaction(body);
  }

  @Get(routesV1.wallet.acpGetEscrowJob)
  async getEscrowJob(@Param("jobId") jobId: string) {
    return this.acpWalletService.getEscrowJob(jobId);
  }

  @Post(routesV1.wallet.acpBurnTokenTr)
  async burnTokenTr(@Body() body: AcpBurnTokenTrDto) {
    return this.acpWalletService.createBurnTokenTransaction(body);
  }

  @Post(routesV1.wallet.acpExecuteBuybackBurn)
  async executeBuybackBurn(@Body() body: AcpExecuteBuybackBurnDto) {
    return this.acpWalletService.executeBuybackBurn(body);
  }

  @Get(routesV1.wallet.acpUsdcBalance)
  async usdcBalance(@Param("walletAddress") walletAddress: string) {
    return this.acpWalletService.getUsdcBalance(walletAddress);
  }

  @Get(routesV1.wallet.acpTxReceipt)
  async txReceipt(@Param("txHash") txHash: string) {
    return this.acpWalletService.getTransactionReceipt(txHash);
  }
}
