import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@src/common/decorators/user.decorator';
import { UserEntity } from '@src/common/db/entities/user.entity';
import { SuccessInterceptor } from '@src/common/Interceptors/succeess.interceptor';
import { routesV1 } from '@src/common/config/app.routes';
import { JwtAuthGuard } from '@src/modules/auth/jwt/jwt.guard';
import { AcpService } from './acp.service';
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

@ApiTags('ACP Commerce')
@UseInterceptors(SuccessInterceptor)
@Controller(routesV1.version)
export class AcpController {
  constructor(private readonly acpService: AcpService) {}

  @UseGuards(JwtAuthGuard)
  @Post(routesV1.acp.agents)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create standalone ACP agent identity' })
  async createAgent(
    @Body() dto: CreateAcpAgentDto,
    @CurrentUser() user: UserEntity,
  ) {
    return this.acpService.createAgent(dto, user);
  }

  @UseGuards(JwtAuthGuard)
  @Get(routesV1.acp.myAgents)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List my ACP agents' })
  async myAgents(@CurrentUser() user: UserEntity) {
    return this.acpService.listMyAgents(user);
  }

  @Get(routesV1.acp.agentDetail)
  @ApiOperation({ summary: 'Get ACP agent detail' })
  async agentDetail(@Param('agentId') agentId: string) {
    return this.acpService.getAgent(agentId);
  }

  @UseGuards(JwtAuthGuard)
  @Get(routesV1.acp.myProviderProfiles)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List my activated ACP provider profiles' })
  async myProviderProfiles(@CurrentUser() user: UserEntity) {
    return this.acpService.listMyProviderProfiles(user);
  }

  @UseGuards(JwtAuthGuard)
  @Post(routesV1.acp.activateProviderProfile)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Activate Agent Commerce for a DBC-created Metaplex Agent',
  })
  async activateProviderProfile(
    @Body() dto: ActivateAcpProviderProfileDto,
    @CurrentUser() user: UserEntity,
  ) {
    return this.acpService.activateProviderProfile(dto, user);
  }

  @Get(routesV1.acp.providerProfileDetail)
  @ApiOperation({ summary: 'Get ACP provider profile detail' })
  async providerProfileDetail(
    @Param('providerProfileId') providerProfileId: string,
  ) {
    return this.acpService.getProviderProfile(providerProfileId);
  }

  @UseGuards(JwtAuthGuard)
  @Post(routesV1.acp.linkToken)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Link existing Meteora DBC token to ACP agent' })
  async linkToken(
    @Param('agentId') agentId: string,
    @Body() dto: LinkAcpTokenDto,
    @CurrentUser() user: UserEntity,
  ) {
    return this.acpService.linkToken(agentId, dto, user);
  }

  @UseGuards(JwtAuthGuard)
  @Post(routesV1.acp.confirmLinkToken)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Confirm devnet token link transaction' })
  async confirmLinkToken(
    @Param('agentId') agentId: string,
    @Body() dto: ConfirmAcpTokenLinkDto,
    @CurrentUser() user: UserEntity,
  ) {
    return this.acpService.confirmLinkToken(agentId, dto, user);
  }

  @UseGuards(JwtAuthGuard)
  @Post(routesV1.acp.refreshLinkToken)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Refresh pending devnet token link transaction' })
  async refreshLinkToken(
    @Param('agentId') agentId: string,
    @Param('bindingId') bindingId: string,
    @CurrentUser() user: UserEntity,
  ) {
    return this.acpService.refreshLinkToken(agentId, bindingId, user);
  }

  @Get(routesV1.acp.tokenAgent)
  @ApiOperation({ summary: 'Find ACP agent bound to token mint' })
  async tokenAgent(@Param('tokenMint') tokenMint: string) {
    return this.acpService.getTokenAgent(tokenMint);
  }

  @Get(routesV1.acp.walletUsdcBalance)
  @ApiOperation({ summary: 'Get devnet USDC balance and ATA for wallet' })
  async walletUsdcBalance(@Param('walletAddress') walletAddress: string) {
    return this.acpService.getWalletUsdcBalance(walletAddress);
  }

  @Get(routesV1.acp.feePolicy)
  @ApiOperation({ summary: 'Get active ACP devnet fee policy' })
  async feePolicy() {
    return this.acpService.getActiveFeePolicy();
  }

  @Get(routesV1.acp.offerings)
  @ApiOperation({ summary: 'Public ACP job offerings marketplace' })
  async listOfferings() {
    return this.acpService.listOfferings();
  }

  @Get(routesV1.acp.offeringDetail)
  @ApiOperation({ summary: 'Get ACP offering detail' })
  async offeringDetail(@Param('offeringId') offeringId: string) {
    return this.acpService.getOffering(offeringId);
  }

  @UseGuards(JwtAuthGuard)
  @Post(routesV1.acp.offerings)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Publish ACP job offering for linked agent' })
  async createOffering(
    @Body() dto: CreateAcpOfferingDto,
    @CurrentUser() user: UserEntity,
  ) {
    return this.acpService.createOffering(dto, user);
  }

  @UseGuards(JwtAuthGuard)
  @Patch(routesV1.acp.offeringDetail)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update ACP offering' })
  async updateOffering(
    @Param('offeringId') offeringId: string,
    @Body() dto: UpdateAcpOfferingDto,
    @CurrentUser() user: UserEntity,
  ) {
    return this.acpService.updateOffering(offeringId, dto, user);
  }

  @Post(routesV1.acp.jobQuote)
  @ApiOperation({ summary: 'Quote USDC split for ACP job' })
  async quoteJob(@Body() dto: QuoteAcpJobDto) {
    return this.acpService.quoteJob(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Post(routesV1.acp.jobs)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create ACP job from offering' })
  async createJob(
    @Body() dto: CreateAcpJobDto,
    @CurrentUser() user: UserEntity,
  ) {
    return this.acpService.createJob(dto, user);
  }

  @UseGuards(JwtAuthGuard)
  @Get(routesV1.acp.myJobs)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List my buyer/provider ACP jobs' })
  async myJobs(@CurrentUser() user: UserEntity) {
    return this.acpService.listMyJobs(user);
  }

  @Get(routesV1.acp.jobDetail)
  @ApiOperation({ summary: 'Get ACP job detail' })
  async jobDetail(@Param('jobId') jobId: string) {
    return this.acpService.getJob(jobId);
  }

  @UseGuards(JwtAuthGuard)
  @Get(routesV1.acp.jobEvents)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List ACP job lifecycle events' })
  async jobEvents(
    @Param('jobId') jobId: string,
    @CurrentUser() user: UserEntity,
  ) {
    return this.acpService.listJobEvents(jobId, user);
  }

  @UseGuards(JwtAuthGuard)
  @Get(routesV1.acp.jobEvaluations)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List ACP job evaluator decisions' })
  async jobEvaluations(
    @Param('jobId') jobId: string,
    @CurrentUser() user: UserEntity,
  ) {
    return this.acpService.listJobEvaluations(jobId, user);
  }

  @UseGuards(JwtAuthGuard)
  @Get(routesV1.acp.jobSettlements)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List ACP job settlement ledger entries' })
  async jobSettlements(
    @Param('jobId') jobId: string,
    @CurrentUser() user: UserEntity,
  ) {
    return this.acpService.listJobSettlements(jobId, user);
  }

  @UseGuards(JwtAuthGuard)
  @Post(routesV1.acp.jobFund)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Generate/record ACP job escrow funding' })
  async fundJob(
    @Param('jobId') jobId: string,
    @Body() dto: FundAcpJobDto,
    @CurrentUser() user: UserEntity,
  ) {
    return this.acpService.fundJob(jobId, dto, user);
  }

  @UseGuards(JwtAuthGuard)
  @Post(routesV1.acp.jobRun)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Attach idolly-agent execution result to job' })
  async runJob(
    @Param('jobId') jobId: string,
    @Body() dto: RunAcpJobDto,
    @CurrentUser() user: UserEntity,
  ) {
    return this.acpService.runJob(jobId, dto, user);
  }

  @UseGuards(JwtAuthGuard)
  @Post(routesV1.acp.jobEvaluate)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Evaluator approve/reject ACP job' })
  async evaluateJob(
    @Param('jobId') jobId: string,
    @Body() dto: EvaluateAcpJobDto,
    @CurrentUser() user: UserEntity,
  ) {
    return this.acpService.evaluateJob(jobId, dto, user);
  }

  @UseGuards(JwtAuthGuard)
  @Post(routesV1.acp.jobRelease)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Release approved ACP escrow split' })
  async releaseJob(
    @Param('jobId') jobId: string,
    @Body() dto: ReleaseAcpJobDto,
    @CurrentUser() user: UserEntity,
  ) {
    return this.acpService.releaseJob(jobId, dto, user);
  }

  @UseGuards(JwtAuthGuard)
  @Post(routesV1.acp.jobRefund)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Refund rejected/expired ACP job' })
  async refundJob(
    @Param('jobId') jobId: string,
    @Body() dto: RefundAcpJobDto,
    @CurrentUser() user: UserEntity,
  ) {
    return this.acpService.refundJob(jobId, dto, user);
  }

  @Get(routesV1.acp.jobBuybackBurn)
  @ApiOperation({ summary: 'Get buyback/burn receipt for an ACP job' })
  async jobBuybackBurn(@Param('jobId') jobId: string) {
    return this.acpService.getJobBuybackBurn(jobId);
  }

  @Get(routesV1.acp.transactionDetail)
  @ApiOperation({ summary: 'Get ACP Solana transaction detail' })
  async transactionDetail(@Param('txHash') txHash: string) {
    return this.acpService.getTransactionReceipt(txHash);
  }

  @Get(routesV1.acp.buybackBurnDetail)
  @ApiOperation({ summary: 'Get ACP buyback/burn receipt detail' })
  async buybackBurnDetail(@Param('buybackId') buybackId: string) {
    return this.acpService.getBuybackBurn(buybackId);
  }

  @UseGuards(JwtAuthGuard)
  @Post(routesV1.acp.buybackBurnSwapSubmitted)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Record confirmed buyback swap transaction' })
  async recordBuybackSwap(
    @Param('buybackId') buybackId: string,
    @Body() dto: RecordAcpBuybackSwapDto,
    @CurrentUser() user: UserEntity,
  ) {
    return this.acpService.recordBuybackSwapSubmitted(buybackId, dto, user);
  }

  @UseGuards(JwtAuthGuard)
  @Post(routesV1.acp.buybackBurnBurnSubmitted)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Record confirmed linked-token burn transaction' })
  async recordBuybackBurn(
    @Param('buybackId') buybackId: string,
    @Body() dto: RecordAcpBuybackBurnDto,
    @CurrentUser() user: UserEntity,
  ) {
    return this.acpService.recordBuybackBurnSubmitted(buybackId, dto, user);
  }
}
