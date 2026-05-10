import { BadRequestException, Inject, Injectable, Logger } from "@nestjs/common";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createBurnInstruction,
  getAccount,
  getAssociatedTokenAddressSync,
  getMint,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { createHash } from "crypto";
import bs58 from "bs58";

import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import {
  generateSigner,
  keypairIdentity,
  publicKey,
  transactionBuilder,
} from "@metaplex-foundation/umi";
import { createV2, findAssetSignerPda } from "@metaplex-foundation/mpl-core";
import {
  findAgentIdentityV1Pda,
  registerIdentityV1,
  safeFetchAgentIdentityV1,
} from "@metaplex-foundation/mpl-agent-registry/dist/src/generated/identity";
import { dasApi } from "@metaplex-foundation/digital-asset-standard-api";

import { S3Client } from "../outs/s3/s3.client";
import { WALLET_DBC, WALLET_S3_UPLOADER } from "../wallet.di-tokens";
import { DbcWeb3Port } from "../outs/web3/solana/dbc.web3.port";
import {
  AcpCreateAgentDto,
  AcpCreateAgentResponseDto,
  AcpBurnTokenTrDto,
  AcpBurnTokenTrResponseDto,
  AcpEscrowAction,
  AcpEscrowActionTrDto,
  AcpEscrowCreateJobTrDto,
  AcpEscrowJobLookupResponseDto,
  AcpEscrowInitializeConfigTrDto,
  AcpEscrowReleaseTrDto,
  AcpEscrowSetPauseTrDto,
  AcpEscrowSubmitResultTrDto,
  AcpEscrowTrResponseDto,
  AcpEscrowUpdateFeePolicyTrDto,
  AcpExecuteBuybackBurnDto,
  AcpExecuteBuybackBurnResponseDto,
  AcpAgentIdentityResponseDto,
  AcpLinkTokenTrDto,
  AcpLinkTokenTrResponseDto,
  AcpTokenBindingLookupResponseDto,
  AcpTxReceiptResponseDto,
  AcpUsdcBalanceResponseDto,
} from "./acp-wallet.dto";
import { DbcSmartBuyTrCommand } from "../commands/dbc-smart-buy-tr/dbc-smart-buy-tr.command";
import { DbcSmartBuyTrService } from "../commands/dbc-smart-buy-tr/dbc-smart-buy-tr.service";

const IDOLLY_API_BASE = process.env.IDOLLY_API_BASE_URL || "https://idolly.ai";
const APP_VERSION = process.env.IDOLLY_APP_VERSION || "1.0.0";
const DEFAULT_IMAGE =
  "https://idolly-prod.s3.ap-southeast-1.amazonaws.com/logo/Logo-Dark.png";
const MEMO_PROGRAM_ID = new PublicKey(
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"
);
const AGENT_TOKEN_BINDING_SEED = "idolly_agent_token";
const ACP_CONFIG_SEED = "idolly_acp_config";
const ACP_JOB_SEED = "idolly_acp_job";
const MAX_RETRIES = 3;

@Injectable()
export class AcpWalletService {
  private readonly platformKey = process.env.PLATFORM_PRIVATE_KEY;
  private readonly collectionAddress = process.env.COLLECTION_ADDRESS;
  private readonly rpcUrl =
    process.env.SOLANA_DEVNET_RPC_URL ||
    process.env.SOLANA_RPC_URL ||
    process.env.HELIUS_RPC_URL ||
    "https://api.devnet.solana.com";
  private readonly usdcMint =
    process.env.ACP_DEVNET_USDC_MINT ||
    "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
  private readonly agentTokenBindingProgramId =
    process.env.ACP_AGENT_TOKEN_BINDING_PROGRAM_ID;
  private readonly escrowProgramId = process.env.ACP_ESCROW_PROGRAM_ID;
  private readonly platformTreasuryWallet =
    process.env.ACP_PLATFORM_TREASURY_WALLET;
  private readonly buybackVaultWallet = process.env.ACP_BUYBACK_VAULT_WALLET;

  constructor(
    @Inject(Logger)
    private readonly logger: Logger = new Logger(AcpWalletService.name),
    @Inject(WALLET_S3_UPLOADER)
    private readonly s3Client: S3Client,
    @Inject(WALLET_DBC)
    private readonly dbcClient: DbcWeb3Port,
    private readonly dbcSmartBuyTrService?: DbcSmartBuyTrService
  ) {}

  async createAgent(
    dto: AcpCreateAgentDto
  ): Promise<AcpCreateAgentResponseDto> {
    const collectionAddress = dto.collectionAddress || this.collectionAddress;
    if (!collectionAddress) {
      throw new BadRequestException("COLLECTION_ADDRESS is required");
    }
    if (!this.platformKey) {
      throw new BadRequestException("PLATFORM_PRIVATE_KEY is required");
    }

    const umi = createUmi(this.rpcUrl).use(dasApi());
    const secretKey = new Uint8Array(bs58.decode(this.platformKey));
    umi.use(keypairIdentity(umi.eddsa.createKeypairFromSecretKey(secretKey)));

    const assetSigner = generateSigner(umi);
    const agentAsset = assetSigner.publicKey.toString();
    const [agentWalletPda] = findAssetSignerPda(umi, {
      asset: assetSigner.publicKey,
    });
    const agentIdentityPda = this.pdaToString(
      findAgentIdentityV1Pda(umi as any, {
        asset: assetSigner.publicKey as any,
      })
    );

    const imageUrl = dto.imageUrl || DEFAULT_IMAGE;
    const nftMetadataUri = await this.uploadToS3(
      this.buildAgentNftMetadata(dto, imageUrl, umi.identity.publicKey.toString())
    );
    const registrationUri = await this.uploadToS3(
      this.buildStandaloneRegistrationDocument({
        dto,
        imageUrl,
        agentAsset,
        agentIdentityPda,
        agentWalletPda: agentWalletPda.toString(),
        collectionAddress,
      })
    );

    const balanceBefore = await umi.rpc.getBalance(umi.identity.publicKey);
    const solBefore = Number(balanceBefore.basisPoints) / 1e9;
    let txCount = 0;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        const createIx = createV2(umi, {
          asset: assetSigner,
          name: dto.name,
          uri: nftMetadataUri,
          collection: publicKey(collectionAddress),
          owner: umi.identity.publicKey,
          plugins: [],
          externalPluginAdapters: [],
        });
        const registerIx = registerIdentityV1(umi as any, {
          asset: assetSigner.publicKey as any,
          collection: publicKey(collectionAddress) as any,
          agentRegistrationUri: registrationUri,
        });

        let combined = transactionBuilder().add(createIx);
        combined = this.addUmiBuilder(combined, registerIx);
        await combined.sendAndConfirm(umi);
        txCount = 1;
        break;
      } catch (singleTxErr: any) {
        this.logger.warn(
          `[ACP agent create] combined tx failed (${attempt}/${MAX_RETRIES}): ${singleTxErr.message?.slice(
            0,
            120
          )}`
        );

        try {
          await createV2(umi, {
            asset: assetSigner,
            name: dto.name,
            uri: nftMetadataUri,
            collection: publicKey(collectionAddress),
            owner: umi.identity.publicKey,
            plugins: [],
            externalPluginAdapters: [],
          }).sendAndConfirm(umi);

          const registerIx = registerIdentityV1(umi as any, {
            asset: publicKey(agentAsset) as any,
            collection: publicKey(collectionAddress) as any,
            agentRegistrationUri: registrationUri,
          });
          await this.addUmiBuilder(transactionBuilder(), registerIx).sendAndConfirm(
            umi
          );
          txCount = 2;
          break;
        } catch (fallbackErr: any) {
          if (attempt === MAX_RETRIES) {
            throw new BadRequestException(
              `ACP agent create failed after ${MAX_RETRIES} attempts: ${fallbackErr.message}`
            );
          }
          await new Promise((resolve) => setTimeout(resolve, attempt * 3000));
        }
      }
    }

    const balanceAfter = await umi.rpc.getBalance(umi.identity.publicKey, {
      commitment: "confirmed",
    });
    const totalCost = solBefore - Number(balanceAfter.basisPoints) / 1e9;
    const registryStatus = (await this.verifyRegistration(umi, agentAsset))
      ? "REGISTERED"
      : "PENDING";

    return {
      agentAsset,
      agentIdentityPda,
      agentWalletPda: agentWalletPda.toString(),
      collectionAddress,
      registrationUri,
      nftMetadataUri,
      registryStatus,
      tokenBindingStatus: "TOKEN_UNLINKED",
      network: "devnet",
      cost: {
        total: `${totalCost.toFixed(6)} SOL`,
        txCount,
      },
    };
  }

  async getAgentIdentity(
    agentAsset: string
  ): Promise<AcpAgentIdentityResponseDto> {
    const umi = createUmi(this.rpcUrl).use(dasApi());
    const asset = publicKey(agentAsset);
    const agentIdentityPda = this.pdaToString(
      findAgentIdentityV1Pda(umi as any, {
        asset: asset as any,
      })
    );
    const [agentWalletPda] = findAssetSignerPda(umi, {
      asset: asset as any,
    });
    const registered = await this.verifyRegistration(umi, agentAsset);

    return {
      agentAsset,
      agentIdentityPda,
      agentWalletPda: agentWalletPda.toString(),
      registered,
      registryStatus: registered ? "REGISTERED" : "PENDING",
      network: "devnet",
    };
  }

  async createLinkTokenTransaction(
    dto: AcpLinkTokenTrDto
  ): Promise<AcpLinkTokenTrResponseDto> {
    const agentAsset = new PublicKey(dto.agentAsset);
    const tokenMint = new PublicKey(dto.tokenMint);
    const requesterWallet = new PublicKey(dto.requesterWallet);
    const creatorWallet = new PublicKey(dto.creatorWallet);

    const connection = this.getConnection();
    let tokenMintExists = false;
    try {
      await getMint(connection, tokenMint);
      tokenMintExists = true;
    } catch {
      tokenMintExists = false;
    }

    let dbcPoolMatchesToken = false;
    try {
      const poolResult = await this.dbcClient.getPoolState(dto.dbcPoolAddress);
      const [poolErr, poolState] = poolResult.intoTuple();
      dbcPoolMatchesToken =
        !poolErr && poolState?.tokenMint?.toBase58() === tokenMint.toBase58();
    } catch {
      dbcPoolMatchesToken = false;
    }

    const requesterMatchesCreatorWallet =
      requesterWallet.toBase58() === creatorWallet.toBase58();
    const bindingProgram = this.agentTokenBindingProgramId
      ? new PublicKey(this.agentTokenBindingProgramId)
      : null;
    const bindingPda = bindingProgram
      ? this
          .deriveAgentTokenBindingPda(bindingProgram, agentAsset, tokenMint)
          .toBase58()
      : undefined;

    if (bindingProgram && (!dto.agentIdentityPda || !dto.agentWalletPda)) {
      throw new BadRequestException(
        "agentIdentityPda and agentWalletPda are required for AgentTokenBinding instruction"
      );
    }

    const transaction = bindingProgram
      ? await this.createAgentTokenBindingTransaction({
          programId: bindingProgram,
          creatorWallet,
          bindingPda: new PublicKey(bindingPda!),
          agentAsset,
          agentIdentity: new PublicKey(dto.agentIdentityPda!),
          agentWallet: new PublicKey(dto.agentWalletPda!),
          tokenMint,
          dbcPool: new PublicKey(dto.dbcPoolAddress),
          dammPool: dto.dammPoolAddress ? new PublicKey(dto.dammPoolAddress) : null,
        })
      : await this.createMemoTransaction(
          requesterWallet,
          JSON.stringify({
            protocol: "idolly-acp",
            action: "link-agent-token",
            agentAsset: dto.agentAsset,
            tokenMint: dto.tokenMint,
            dbcPoolAddress: dto.dbcPoolAddress,
            dammPoolAddress: dto.dammPoolAddress ?? null,
            creatorWallet: dto.creatorWallet,
            agentTokenBindingPda: bindingPda ?? null,
            idempotencyKey: dto.idempotencyKey ?? null,
          })
        );

    return {
      success:
        tokenMintExists && dbcPoolMatchesToken && requesterMatchesCreatorWallet,
      bindingMode: "IDOLLY_AGENT_TOKEN_BINDING",
      metaplexSetAgentTokenAvailable: false,
      requiresProgramDeploy: !this.agentTokenBindingProgramId,
      agentTokenBindingPda: bindingPda,
      transaction,
      transactionDescription: bindingProgram
        ? "Anchor instruction that writes the canonical Idolly AgentTokenBinding PDA."
        : "Wallet signature memo proving the creator's intent to link an existing Meteora DBC token. Canonical PDA write requires ACP_AGENT_TOKEN_BINDING_PROGRAM_ID.",
      verification: {
        tokenMintExists,
        dbcPoolMatchesToken,
        requesterMatchesCreatorWallet,
      },
      message: this.agentTokenBindingProgramId
        ? "AgentTokenBinding transaction generated. Confirm the tx before marking binding LINKED."
        : "No Metaplex set-agent-token client was found locally; deploy Idolly AgentTokenBinding program to make this canonical on-chain.",
    };
  }

  async getTokenAgentBinding(
    tokenMintAddress: string,
    agentAssetAddress?: string
  ): Promise<AcpTokenBindingLookupResponseDto> {
    const connection = this.getConnection();
    const tokenMint = new PublicKey(tokenMintAddress);
    const programId = this.agentTokenBindingProgramId
      ? new PublicKey(this.agentTokenBindingProgramId)
      : null;

    let tokenMintExists = false;
    try {
      await getMint(connection, tokenMint);
      tokenMintExists = true;
    } catch {
      tokenMintExists = false;
    }

    if (!programId || !agentAssetAddress) {
      return {
        tokenMint: tokenMint.toBase58(),
        agentAsset: agentAssetAddress,
        programId: programId?.toBase58(),
        requiresProgramDeploy: !programId,
        requiresAgentAsset: !agentAssetAddress,
        tokenMintExists,
        accountExists: false,
        network: "devnet",
        message: !programId
          ? "ACP_AGENT_TOKEN_BINDING_PROGRAM_ID is required to derive the canonical binding PDA."
          : "agentAsset query parameter is required to derive the canonical binding PDA.",
      };
    }

    const agentAsset = new PublicKey(agentAssetAddress);
    const bindingPda = this.deriveAgentTokenBindingPda(
      programId,
      agentAsset,
      tokenMint
    );
    const account = await connection.getAccountInfo(bindingPda, "confirmed");

    return {
      tokenMint: tokenMint.toBase58(),
      agentAsset: agentAsset.toBase58(),
      programId: programId.toBase58(),
      requiresProgramDeploy: false,
      requiresAgentAsset: false,
      agentTokenBindingPda: bindingPda.toBase58(),
      tokenMintExists,
      accountExists: account !== null,
      owner: account?.owner.toBase58(),
      lamports: account?.lamports,
      dataLength: account?.data.length,
      network: "devnet",
    };
  }

  async createEscrowJobTransaction(
    dto: AcpEscrowCreateJobTrDto
  ): Promise<AcpEscrowTrResponseDto> {
    const programId = this.getEscrowProgramId();
    if (!programId) return this.missingEscrowProgramResponse("CREATE_JOB", dto.jobId);

    const buyerWallet = new PublicKey(dto.buyerWallet);
    const providerWallet = new PublicKey(dto.providerWallet);
    const evaluatorWallet = new PublicKey(dto.evaluatorWallet);
    const agentAsset = new PublicKey(dto.agentAsset);
    const agentTokenBinding = dto.agentTokenBindingPda
      ? new PublicKey(dto.agentTokenBindingPda)
      : PublicKey.default;
    const linkedTokenMint = new PublicKey(dto.linkedTokenMint);
    const usdcMint = new PublicKey(this.usdcMint);
    const configPda = this.deriveEscrowConfigPda(programId, usdcMint);
    const jobSeed = this.jobSeed(dto.jobId);
    const jobEscrowPda = this.deriveEscrowJobPda(programId, jobSeed);
    const vaultAta = getAssociatedTokenAddressSync(usdcMint, jobEscrowPda, true);
    const mintInfo = await getMint(this.getConnection(), usdcMint);
    const amountUsdc = this.toTokenAmount(dto.amountUsdc, mintInfo.decimals);
    const deadlineUnix =
      dto.deadlineUnix ?? Math.floor(Date.now() / 1000) + 60 * 60;
    const artifactHash = this.bytes32(dto.artifactHash || dto.jobId);

    const instruction = new TransactionInstruction({
      programId,
      keys: [
        this.key(configPda, false, false),
        this.key(jobEscrowPda, false, true),
        this.key(buyerWallet, true, true),
        this.key(providerWallet, false, false),
        this.key(evaluatorWallet, false, false),
        this.key(agentAsset, false, false),
        this.key(agentTokenBinding, false, false),
        this.key(linkedTokenMint, false, false),
        this.key(usdcMint, false, false),
        this.key(vaultAta, false, true),
        this.key(TOKEN_PROGRAM_ID, false, false),
        this.key(ASSOCIATED_TOKEN_PROGRAM_ID, false, false),
        this.key(SystemProgram.programId, false, false),
      ],
      data: Buffer.concat([
        this.discriminator("create_job"),
        jobSeed,
        this.u64(amountUsdc),
        this.i64(BigInt(deadlineUnix)),
        artifactHash,
      ]),
    });

    return this.escrowInstructionResponse(
      "CREATE_JOB",
      dto.jobId,
      buyerWallet,
      programId,
      jobEscrowPda,
      vaultAta,
      instruction,
      {
        configPda: configPda.toBase58(),
        usdcMint: usdcMint.toBase58(),
        amountRaw: amountUsdc.toString(),
        deadlineUnix: String(deadlineUnix),
      }
    );
  }

  async createEscrowInitializeConfigTransaction(
    dto: AcpEscrowInitializeConfigTrDto
  ): Promise<AcpEscrowTrResponseDto> {
    const programId = this.getEscrowProgramId();
    if (!programId) return this.missingEscrowProgramResponse("INITIALIZE_CONFIG", "config");

    const authorityWallet = new PublicKey(dto.authorityWallet);
    const usdcMint = new PublicKey(this.usdcMint);
    const platformTreasury = new PublicKey(
      dto.platformTreasuryWallet ||
        this.platformTreasuryWallet ||
        dto.authorityWallet
    );
    const buybackVault = new PublicKey(
      dto.buybackVaultWallet || this.buybackVaultWallet || dto.authorityWallet
    );
    const configPda = this.deriveEscrowConfigPda(programId, usdcMint);
    const feePolicy = {
      providerBps: dto.providerBps ?? 8000,
      platformBps: dto.platformBps ?? 1000,
      burnOrBuybackBps: dto.burnOrBuybackBps ?? 1000,
      evaluatorBps: dto.evaluatorBps ?? 0,
    };
    this.assertFeePolicy(feePolicy);

    const instruction = new TransactionInstruction({
      programId,
      keys: [
        this.key(configPda, false, true),
        this.key(authorityWallet, true, true),
        this.key(usdcMint, false, false),
        this.key(platformTreasury, false, false),
        this.key(buybackVault, false, false),
        this.key(SystemProgram.programId, false, false),
      ],
      data: Buffer.concat([
        this.discriminator("initialize_config"),
        this.feePolicyBuffer(feePolicy),
      ]),
    });

    return this.escrowInstructionResponse(
      "INITIALIZE_CONFIG",
      "config",
      authorityWallet,
      programId,
      configPda,
      undefined,
      instruction,
      {
        configPda: configPda.toBase58(),
        usdcMint: usdcMint.toBase58(),
        platformTreasury: platformTreasury.toBase58(),
        buybackVault: buybackVault.toBase58(),
      }
    );
  }

  async createEscrowUpdateFeePolicyTransaction(
    dto: AcpEscrowUpdateFeePolicyTrDto
  ): Promise<AcpEscrowTrResponseDto> {
    const programId = this.getEscrowProgramId();
    if (!programId) {
      return this.missingEscrowProgramResponse("UPDATE_FEE_POLICY", "config");
    }

    const authorityWallet = new PublicKey(dto.authorityWallet);
    const usdcMint = new PublicKey(this.usdcMint);
    const configPda = this.deriveEscrowConfigPda(programId, usdcMint);
    const feePolicy = {
      providerBps: dto.providerBps,
      platformBps: dto.platformBps,
      burnOrBuybackBps: dto.burnOrBuybackBps,
      evaluatorBps: dto.evaluatorBps,
    };
    this.assertFeePolicy(feePolicy);

    const instruction = new TransactionInstruction({
      programId,
      keys: [
        this.key(configPda, false, true),
        this.key(authorityWallet, true, false),
      ],
      data: Buffer.concat([
        this.discriminator("update_fee_policy"),
        this.feePolicyBuffer(feePolicy),
      ]),
    });

    return this.configInstructionResponse(
      "UPDATE_FEE_POLICY",
      authorityWallet,
      programId,
      configPda,
      instruction,
      { usdcMint: usdcMint.toBase58() }
    );
  }

  async createEscrowSetPauseTransaction(
    dto: AcpEscrowSetPauseTrDto
  ): Promise<AcpEscrowTrResponseDto> {
    const programId = this.getEscrowProgramId();
    if (!programId) {
      return this.missingEscrowProgramResponse("SET_PAUSE", "config");
    }

    const authorityWallet = new PublicKey(dto.authorityWallet);
    const usdcMint = new PublicKey(this.usdcMint);
    const configPda = this.deriveEscrowConfigPda(programId, usdcMint);
    const instruction = new TransactionInstruction({
      programId,
      keys: [
        this.key(configPda, false, true),
        this.key(authorityWallet, true, false),
      ],
      data: Buffer.concat([
        this.discriminator("set_pause"),
        Buffer.from([dto.paused ? 1 : 0]),
      ]),
    });

    return this.configInstructionResponse(
      "SET_PAUSE",
      authorityWallet,
      programId,
      configPda,
      instruction,
      { paused: String(dto.paused), usdcMint: usdcMint.toBase58() }
    );
  }

  async createEscrowFundTransaction(
    dto: AcpEscrowActionTrDto
  ): Promise<AcpEscrowTrResponseDto> {
    const programId = this.getEscrowProgramId();
    if (!programId) return this.missingEscrowProgramResponse("FUND_JOB", dto.jobId);

    const buyerWallet = new PublicKey(dto.walletAddress);
    const usdcMint = new PublicKey(this.usdcMint);
    const configPda = this.deriveEscrowConfigPda(programId, usdcMint);
    const jobSeed = this.jobSeed(dto.jobId);
    const jobEscrowPda = this.deriveEscrowJobPda(programId, jobSeed);
    const vaultAta = getAssociatedTokenAddressSync(usdcMint, jobEscrowPda, true);
    const buyerAta = getAssociatedTokenAddressSync(usdcMint, buyerWallet);
    const instruction = new TransactionInstruction({
      programId,
      keys: [
        this.key(configPda, false, false),
        this.key(jobEscrowPda, false, true),
        this.key(buyerWallet, true, true),
        this.key(usdcMint, false, false),
        this.key(buyerAta, false, true),
        this.key(vaultAta, false, true),
        this.key(TOKEN_PROGRAM_ID, false, false),
      ],
      data: this.discriminator("fund_job"),
    });

    return this.escrowInstructionResponse(
      "FUND_JOB",
      dto.jobId,
      buyerWallet,
      programId,
      jobEscrowPda,
      vaultAta,
      instruction,
      { buyerAta: buyerAta.toBase58(), configPda: configPda.toBase58() }
    );
  }

  async createEscrowSubmitResultTransaction(
    dto: AcpEscrowSubmitResultTrDto
  ): Promise<AcpEscrowTrResponseDto> {
    const programId = this.getEscrowProgramId();
    if (!programId) {
      return this.missingEscrowProgramResponse("SUBMIT_RESULT", dto.jobId);
    }

    const submitter = new PublicKey(dto.walletAddress);
    const usdcMint = new PublicKey(this.usdcMint);
    const configPda = this.deriveEscrowConfigPda(programId, usdcMint);
    const jobSeed = this.jobSeed(dto.jobId);
    const jobEscrowPda = this.deriveEscrowJobPda(programId, jobSeed);
    const vaultAta = getAssociatedTokenAddressSync(usdcMint, jobEscrowPda, true);
    const instruction = new TransactionInstruction({
      programId,
      keys: [
        this.key(configPda, false, false),
        this.key(jobEscrowPda, false, true),
        this.key(submitter, true, false),
      ],
      data: Buffer.concat([
        this.discriminator("submit_result"),
        this.bytes32(dto.deliverableHash),
      ]),
    });

    return this.escrowInstructionResponse(
      "SUBMIT_RESULT",
      dto.jobId,
      submitter,
      programId,
      jobEscrowPda,
      vaultAta,
      instruction,
      { configPda: configPda.toBase58() }
    );
  }

  async createEscrowApproveTransaction(
    dto: AcpEscrowReleaseTrDto
  ): Promise<AcpEscrowTrResponseDto> {
    const programId = this.getEscrowProgramId();
    if (!programId) return this.missingEscrowProgramResponse("APPROVE_JOB", dto.jobId);

    const evaluatorWallet = new PublicKey(dto.evaluatorWallet || dto.walletAddress);
    const providerWallet = new PublicKey(dto.providerWallet || dto.walletAddress);
    const usdcMint = new PublicKey(this.usdcMint);
    const configPda = this.deriveEscrowConfigPda(programId, usdcMint);
    const escrowConfig = await this.fetchEscrowConfigAccount(programId, configPda);
    const platformTreasury =
      escrowConfig?.platformTreasury ||
      new PublicKey(this.platformTreasuryWallet || dto.walletAddress);
    const buybackVault =
      escrowConfig?.buybackVault ||
      new PublicKey(this.buybackVaultWallet || dto.walletAddress);
    const jobSeed = this.jobSeed(dto.jobId);
    const jobEscrowPda = this.deriveEscrowJobPda(programId, jobSeed);
    const vaultAta = getAssociatedTokenAddressSync(usdcMint, jobEscrowPda, true);
    const providerAta = getAssociatedTokenAddressSync(usdcMint, providerWallet, true);
    const platformAta = getAssociatedTokenAddressSync(usdcMint, platformTreasury, true);
    const buybackAta = getAssociatedTokenAddressSync(usdcMint, buybackVault, true);
    const evaluatorAta = getAssociatedTokenAddressSync(usdcMint, evaluatorWallet, true);
    const createDestinationAtaInstructions = [
      createAssociatedTokenAccountIdempotentInstruction(
        evaluatorWallet,
        providerAta,
        providerWallet,
        usdcMint
      ),
      createAssociatedTokenAccountIdempotentInstruction(
        evaluatorWallet,
        platformAta,
        platformTreasury,
        usdcMint
      ),
      createAssociatedTokenAccountIdempotentInstruction(
        evaluatorWallet,
        buybackAta,
        buybackVault,
        usdcMint
      ),
      createAssociatedTokenAccountIdempotentInstruction(
        evaluatorWallet,
        evaluatorAta,
        evaluatorWallet,
        usdcMint
      ),
    ];
    const instruction = new TransactionInstruction({
      programId,
      keys: [
        this.key(configPda, false, false),
        this.key(jobEscrowPda, false, true),
        this.key(evaluatorWallet, true, false),
        this.key(usdcMint, false, false),
        this.key(vaultAta, false, true),
        this.key(providerAta, false, true),
        this.key(platformAta, false, true),
        this.key(buybackAta, false, true),
        this.key(evaluatorAta, false, true),
        this.key(TOKEN_PROGRAM_ID, false, false),
      ],
      data: this.discriminator("approve_job"),
    });

    return this.escrowInstructionResponse(
      "APPROVE_JOB",
      dto.jobId,
      evaluatorWallet,
      programId,
      jobEscrowPda,
      vaultAta,
      [...createDestinationAtaInstructions, instruction],
      {
        providerAta: providerAta.toBase58(),
        platformAta: platformAta.toBase58(),
        buybackAta: buybackAta.toBase58(),
        evaluatorAta: evaluatorAta.toBase58(),
        configPda: configPda.toBase58(),
        platformTreasury: platformTreasury.toBase58(),
        buybackVault: buybackVault.toBase58(),
        escrowConfigSource: escrowConfig ? "chain" : "env",
      }
    );
  }

  async createEscrowRejectTransaction(
    dto: AcpEscrowActionTrDto
  ): Promise<AcpEscrowTrResponseDto> {
    const programId = this.getEscrowProgramId();
    if (!programId) return this.missingEscrowProgramResponse("REJECT_JOB", dto.jobId);

    const evaluatorWallet = new PublicKey(dto.walletAddress);
    const buyerWallet = new PublicKey(dto.buyerWallet || dto.walletAddress);
    const usdcMint = new PublicKey(this.usdcMint);
    const configPda = this.deriveEscrowConfigPda(programId, usdcMint);
    const jobSeed = this.jobSeed(dto.jobId);
    const jobEscrowPda = this.deriveEscrowJobPda(programId, jobSeed);
    const vaultAta = getAssociatedTokenAddressSync(usdcMint, jobEscrowPda, true);
    const buyerAta = getAssociatedTokenAddressSync(usdcMint, buyerWallet);
    const instruction = new TransactionInstruction({
      programId,
      keys: [
        this.key(configPda, false, false),
        this.key(jobEscrowPda, false, true),
        this.key(evaluatorWallet, true, false),
        this.key(usdcMint, false, false),
        this.key(vaultAta, false, true),
        this.key(buyerAta, false, true),
        this.key(TOKEN_PROGRAM_ID, false, false),
      ],
      data: this.discriminator("reject_job"),
    });

    return this.escrowInstructionResponse(
      "REJECT_JOB",
      dto.jobId,
      evaluatorWallet,
      programId,
      jobEscrowPda,
      vaultAta,
      instruction,
      { buyerAta: buyerAta.toBase58(), configPda: configPda.toBase58() }
    );
  }

  async createEscrowCancelExpiredTransaction(
    dto: AcpEscrowActionTrDto
  ): Promise<AcpEscrowTrResponseDto> {
    const programId = this.getEscrowProgramId();
    if (!programId) {
      return this.missingEscrowProgramResponse("CANCEL_EXPIRED_JOB", dto.jobId);
    }

    const callerWallet = new PublicKey(dto.walletAddress);
    const buyerWallet = new PublicKey(dto.buyerWallet || dto.walletAddress);
    const usdcMint = new PublicKey(this.usdcMint);
    const configPda = this.deriveEscrowConfigPda(programId, usdcMint);
    const jobSeed = this.jobSeed(dto.jobId);
    const jobEscrowPda = this.deriveEscrowJobPda(programId, jobSeed);
    const vaultAta = getAssociatedTokenAddressSync(usdcMint, jobEscrowPda, true);
    const buyerAta = getAssociatedTokenAddressSync(usdcMint, buyerWallet);
    const instruction = new TransactionInstruction({
      programId,
      keys: [
        this.key(configPda, false, false),
        this.key(jobEscrowPda, false, true),
        this.key(callerWallet, true, false),
        this.key(usdcMint, false, false),
        this.key(vaultAta, false, true),
        this.key(buyerAta, false, true),
        this.key(TOKEN_PROGRAM_ID, false, false),
      ],
      data: this.discriminator("cancel_expired_job"),
    });

    return this.escrowInstructionResponse(
      "CANCEL_EXPIRED_JOB",
      dto.jobId,
      callerWallet,
      programId,
      jobEscrowPda,
      vaultAta,
      instruction,
      { buyerAta: buyerAta.toBase58(), configPda: configPda.toBase58() }
    );
  }

  async getEscrowJob(jobId: string): Promise<AcpEscrowJobLookupResponseDto> {
    const programId = this.getEscrowProgramId();
    const fallbackProgram = PublicKey.default;
    const usdcMint = new PublicKey(this.usdcMint);
    const jobSeed = this.jobSeed(jobId);
    const jobEscrowPda = this.deriveEscrowJobPda(
      programId || fallbackProgram,
      jobSeed
    );
    const vaultAta = getAssociatedTokenAddressSync(usdcMint, jobEscrowPda, true);

    if (!programId) {
      return {
        jobId,
        requiresProgramDeploy: true,
        jobEscrowPda: jobEscrowPda.toBase58(),
        vaultAta: vaultAta.toBase58(),
        accountExists: false,
        network: "devnet",
        message:
          "ACP_ESCROW_PROGRAM_ID is required before escrow job accounts can be checked on devnet.",
      };
    }

    const account = await this.getConnection().getAccountInfo(
      jobEscrowPda,
      "confirmed"
    );
    const decoded = account ? this.decodeEscrowJobAccount(account.data) : {};

    return {
      jobId,
      programId: programId.toBase58(),
      requiresProgramDeploy: false,
      jobEscrowPda: jobEscrowPda.toBase58(),
      vaultAta: vaultAta.toBase58(),
      accountExists: account !== null,
      ...decoded,
      owner: account?.owner.toBase58(),
      lamports: account?.lamports,
      dataLength: account?.data.length,
      network: "devnet",
    };
  }

  async getUsdcBalance(
    walletAddress: string
  ): Promise<AcpUsdcBalanceResponseDto> {
    const connection = this.getConnection();
    const owner = new PublicKey(walletAddress);
    const mint = new PublicKey(this.usdcMint);
    const ata = getAssociatedTokenAddressSync(mint, owner);
    const mintInfo = await getMint(connection, mint);

    let balance = "0";
    try {
      const account = await getAccount(connection, ata);
      balance = (
        Number(account.amount) / Math.pow(10, mintInfo.decimals)
      ).toString();
    } catch {
      balance = "0";
    }

    return {
      walletAddress: owner.toBase58(),
      usdcMint: mint.toBase58(),
      ata: ata.toBase58(),
      balance,
      decimals: mintInfo.decimals,
      network: "devnet",
    };
  }

  async getTransactionReceipt(txHash: string): Promise<AcpTxReceiptResponseDto> {
    const connection = this.getConnection();
    const signatureStatus = await connection.getSignatureStatus(txHash, {
      searchTransactionHistory: true,
    });
    const status = signatureStatus.value;

    if (!status) {
      return {
        txHash,
        found: false,
        successful: false,
        network: "devnet",
        explorerUrl: this.solanaExplorerUrl(txHash),
        message: "Transaction signature was not found on the configured devnet RPC.",
      };
    }

    const parsed = await connection.getParsedTransaction(txHash, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
    const message = parsed?.transaction?.message as any;
    const accountKeys = Array.isArray(message?.accountKeys)
      ? message.accountKeys.map((key: any) => ({
          pubkey: key.pubkey?.toBase58?.() ?? String(key.pubkey ?? key),
          signer: Boolean(key.signer),
          writable: Boolean(key.writable),
          source: key.source,
        }))
      : [];
    const instructions = Array.isArray(message?.instructions)
      ? message.instructions.map((instruction: any, index: number) => ({
          index,
          program: instruction.program,
          programId:
            instruction.programId?.toBase58?.() ??
            String(instruction.programId ?? ""),
          parsed: instruction.parsed,
          type: instruction.parsed?.type,
        }))
      : [];

    return {
      txHash,
      found: true,
      successful: status.err === null,
      slot: status.slot,
      confirmationStatus: status.confirmationStatus,
      confirmations: status.confirmations,
      err: status.err,
      blockTime: parsed?.blockTime ?? null,
      fee: parsed?.meta?.fee ?? null,
      network: "devnet",
      explorerUrl: this.solanaExplorerUrl(txHash),
      signers: accountKeys.filter((key) => key.signer).map((key) => key.pubkey),
      accountKeys,
      instructions,
      tokenBalanceChanges: this.getTokenBalanceChanges(parsed?.meta),
      solBalanceChanges: this.getSolBalanceChanges(accountKeys, parsed?.meta),
    };
  }

  async createBurnTokenTransaction(
    dto: AcpBurnTokenTrDto
  ): Promise<AcpBurnTokenTrResponseDto> {
    const connection = this.getConnection();
    const owner = new PublicKey(dto.ownerWallet);
    const mint = new PublicKey(dto.tokenMint);
    const mintInfo = await getMint(connection, mint);
    const ownerTokenAta = getAssociatedTokenAddressSync(mint, owner);
    const amountRaw =
      dto.amountRaw !== undefined
        ? BigInt(dto.amountRaw)
        : this.toTokenAmount(dto.amountUi ?? 0, mintInfo.decimals);

    if (amountRaw <= 0n) {
      throw new BadRequestException("amountRaw or amountUi must be greater than 0");
    }

    const instruction = createBurnInstruction(
      ownerTokenAta,
      mint,
      owner,
      amountRaw
    );

    return {
      success: true,
      tokenMint: mint.toBase58(),
      ownerWallet: owner.toBase58(),
      ownerTokenAta: ownerTokenAta.toBase58(),
      amountRaw: amountRaw.toString(),
      decimals: mintInfo.decimals,
      transaction: await this.createTransaction(owner, [instruction]),
      transactionDescription:
        "SPL token burn transaction for ACP buyback/burn proof.",
      network: "devnet",
    };
  }

  async executeBuybackBurn(
    dto: AcpExecuteBuybackBurnDto
  ): Promise<AcpExecuteBuybackBurnResponseDto> {
    if (!this.dbcSmartBuyTrService) {
      throw new BadRequestException("DBC smart buy transaction service is unavailable");
    }

    const connection = this.getConnection();
    const executor = this.resolveBuybackExecutorKeypair(dto.executorWallet);
    const executorWallet = executor.publicKey.toBase58();
    const tokenMint = new PublicKey(dto.tokenMint);
    const ownerTokenAta = getAssociatedTokenAddressSync(tokenMint, executor.publicKey);
    const tokenBalanceBefore = await this.readTokenAccountAmount(
      connection,
      ownerTokenAta
    );
    const slippageBps = dto.slippageBps ?? 500;

    const smartBuyResult = await this.dbcSmartBuyTrService.execute(
      new DbcSmartBuyTrCommand({
        walletAddress: executorWallet,
        poolAddress: dto.poolAddress,
        configAddress: dto.configAddress,
        amountSol: dto.amountSol,
        slippageBps,
        dammPoolAddress: dto.dammPoolAddress,
      })
    );
    const [smartBuyError, smartBuy] = smartBuyResult.intoTuple();
    if (smartBuyError || !smartBuy) {
      throw new BadRequestException(
        smartBuyError?.message || "Failed to create DBC buyback transaction"
      );
    }
    if (!Array.isArray(smartBuy.transactions) || smartBuy.transactions.length === 0) {
      throw new BadRequestException("DBC smart buy did not return any transaction");
    }

    const swapTxHashes: string[] = [];
    for (const transaction of smartBuy.transactions) {
      const txHash = await this.signSendAndConfirmTransaction(
        connection,
        transaction,
        executor
      );
      swapTxHashes.push(txHash);
    }

    const tokenBalanceAfterBuy = await this.readTokenAccountAmount(
      connection,
      ownerTokenAta
    );
    const burnAmountRaw = tokenBalanceAfterBuy - tokenBalanceBefore;
    if (burnAmountRaw <= 0n) {
      throw new BadRequestException(
        "DBC buyback completed but no linked token balance increase was detected"
      );
    }

    const burn = await this.createBurnTokenTransaction({
      ownerWallet: executorWallet,
      tokenMint: tokenMint.toBase58(),
      amountRaw: burnAmountRaw.toString(),
    });
    const burnTxHash = await this.signSendAndConfirmTransaction(
      connection,
      burn.transaction,
      executor
    );
    const tokenBalanceAfterBurn = await this.readTokenAccountAmount(
      connection,
      ownerTokenAta
    );

    return {
      success: true,
      executorWallet,
      tokenMint: tokenMint.toBase58(),
      ownerTokenAta: ownerTokenAta.toBase58(),
      amountSol: dto.amountSol,
      slippageBps,
      swapTxHashes,
      burnTxHash,
      burnAmountRaw: burnAmountRaw.toString(),
      tokenBalanceBeforeRaw: tokenBalanceBefore.toString(),
      tokenBalanceAfterBuyRaw: tokenBalanceAfterBuy.toString(),
      tokenBalanceAfterBurnRaw: tokenBalanceAfterBurn.toString(),
      smartBuy,
      burn,
      network: "devnet",
    };
  }

  private async createAgentTokenBindingTransaction(params: {
    programId: PublicKey;
    creatorWallet: PublicKey;
    bindingPda: PublicKey;
    agentAsset: PublicKey;
    agentIdentity: PublicKey;
    agentWallet: PublicKey;
    tokenMint: PublicKey;
    dbcPool: PublicKey;
    dammPool: PublicKey | null;
  }): Promise<string> {
    const instruction = new TransactionInstruction({
      programId: params.programId,
      keys: [
        this.key(params.bindingPda, false, true),
        this.key(params.agentAsset, false, false),
        this.key(params.agentIdentity, false, false),
        this.key(params.agentWallet, false, false),
        this.key(params.tokenMint, false, false),
        this.key(params.dbcPool, false, false),
        this.key(params.creatorWallet, true, true),
        this.key(SystemProgram.programId, false, false),
      ],
      data: Buffer.concat([
        this.discriminator("link_agent_token"),
        this.u16(1),
        this.optionPubkey(params.dammPool),
      ]),
    });

    return this.createTransaction(params.creatorWallet, [instruction]);
  }

  private async escrowInstructionResponse(
    action: AcpEscrowAction | "INITIALIZE_CONFIG",
    jobId: string,
    feePayer: PublicKey,
    programId: PublicKey,
    jobEscrowPda: PublicKey,
    vaultAta: PublicKey | undefined,
    instruction: TransactionInstruction | TransactionInstruction[],
    accounts: Record<string, string> = {}
  ): Promise<AcpEscrowTrResponseDto> {
    return {
      success: true,
      requiresProgramDeploy: false,
      programId: programId.toBase58(),
      jobEscrowPda: jobEscrowPda.toBase58(),
      vaultAta: vaultAta?.toBase58(),
      transaction: await this.createTransaction(
        feePayer,
        Array.isArray(instruction) ? instruction : [instruction]
      ),
      transactionDescription:
        `${action} Anchor instruction for the Idolly ACP USDC escrow program.`,
      accounts: {
        ...accounts,
        feePayer: feePayer.toBase58(),
        usdcMint: this.usdcMint,
      },
    };
  }

  private async configInstructionResponse(
    action: AcpEscrowAction | "INITIALIZE_CONFIG",
    feePayer: PublicKey,
    programId: PublicKey,
    configPda: PublicKey,
    instruction: TransactionInstruction | TransactionInstruction[],
    accounts: Record<string, string> = {}
  ): Promise<AcpEscrowTrResponseDto> {
    return {
      success: true,
      requiresProgramDeploy: false,
      programId: programId.toBase58(),
      configPda: configPda.toBase58(),
      transaction: await this.createTransaction(
        feePayer,
        Array.isArray(instruction) ? instruction : [instruction]
      ),
      transactionDescription:
        `${action} Anchor instruction for the Idolly ACP USDC escrow program.`,
      accounts: {
        ...accounts,
        feePayer: feePayer.toBase58(),
        usdcMint: this.usdcMint,
      },
    };
  }

  private missingEscrowProgramResponse(
    action: AcpEscrowAction | "INITIALIZE_CONFIG",
    jobId: string
  ): AcpEscrowTrResponseDto {
    const fallbackProgram = PublicKey.default;
    const jobSeed = this.jobSeed(jobId);
    const jobEscrowPda = PublicKey.findProgramAddressSync(
      [Buffer.from(ACP_JOB_SEED), jobSeed],
      fallbackProgram
    )[0];
    return {
      success: false,
      requiresProgramDeploy: true,
      jobEscrowPda: jobEscrowPda.toBase58(),
      transactionDescription: `${action} requires ACP_ESCROW_PROGRAM_ID.`,
      message:
        "Deploy idolly-acp-escrow on devnet before generating spendable USDC escrow transactions.",
    };
  }

  private getEscrowProgramId(): PublicKey | null {
    return this.escrowProgramId ? new PublicKey(this.escrowProgramId) : null;
  }

  private deriveEscrowConfigPda(programId: PublicKey, usdcMint: PublicKey): PublicKey {
    return PublicKey.findProgramAddressSync(
      [Buffer.from(ACP_CONFIG_SEED), usdcMint.toBuffer()],
      programId
    )[0];
  }

  private deriveEscrowJobPda(programId: PublicKey, jobSeed: Buffer): PublicKey {
    return PublicKey.findProgramAddressSync(
      [Buffer.from(ACP_JOB_SEED), jobSeed],
      programId
    )[0];
  }

  private deriveAgentTokenBindingPda(
    programId: PublicKey,
    agentAsset: PublicKey,
    tokenMint: PublicKey
  ): PublicKey {
    return PublicKey.findProgramAddressSync(
      [
        Buffer.from(AGENT_TOKEN_BINDING_SEED),
        agentAsset.toBuffer(),
        tokenMint.toBuffer(),
      ],
      programId
    )[0];
  }

  private jobSeed(jobId: string): Buffer {
    return createHash("sha256").update(jobId).digest().subarray(0, 32);
  }

  private decodeEscrowJobAccount(data: Buffer): {
    status?: AcpEscrowJobLookupResponseDto["status"];
    amountUsdcRaw?: string;
    deadlineUnix?: number;
  } {
    const amountOffset = 8 + 32 * 10;
    const deadlineOffset = amountOffset + 8;
    const statusOffset = deadlineOffset + 8 + 32 + 32;
    if (data.length <= statusOffset) return {};

    const statusMap: Record<number, AcpEscrowJobLookupResponseDto["status"]> = {
      0: "CREATED",
      1: "FUNDED",
      2: "SUBMITTED",
      3: "RELEASED",
      4: "REFUNDED",
      5: "EXPIRED",
    };
    return {
      status: statusMap[data.readUInt8(statusOffset)] || "UNKNOWN",
      amountUsdcRaw: data.readBigUInt64LE(amountOffset).toString(),
      deadlineUnix: Number(data.readBigInt64LE(deadlineOffset)),
    };
  }

  private async fetchEscrowConfigAccount(
    programId: PublicKey,
    configPda: PublicKey
  ): Promise<{ platformTreasury: PublicKey; buybackVault: PublicKey } | null> {
    const connection = this.getConnection() as any;
    if (typeof connection.getAccountInfo !== "function") return null;

    const account = await connection.getAccountInfo(configPda, "confirmed");
    const data = account?.data as Buffer | undefined;
    if (!data || data.length < 8 + 32 * 4) return null;
    if (account.owner && !account.owner.equals(programId)) return null;

    const platformTreasuryOffset = 8 + 32 + 32;
    const buybackVaultOffset = platformTreasuryOffset + 32;
    return {
      platformTreasury: new PublicKey(
        data.subarray(platformTreasuryOffset, platformTreasuryOffset + 32)
      ),
      buybackVault: new PublicKey(
        data.subarray(buybackVaultOffset, buybackVaultOffset + 32)
      ),
    };
  }

  private bytes32(value: string): Buffer {
    const normalized = value.replace(/^sha256:/, "");
    if (/^[a-fA-F0-9]{64}$/.test(normalized)) {
      return Buffer.from(normalized, "hex");
    }
    return createHash("sha256").update(value).digest().subarray(0, 32);
  }

  private discriminator(name: string): Buffer {
    return createHash("sha256")
      .update(`global:${name}`)
      .digest()
      .subarray(0, 8);
  }

  private key(pubkey: PublicKey, isSigner: boolean, isWritable: boolean) {
    return { pubkey, isSigner, isWritable };
  }

  private u16(value: number): Buffer {
    const buffer = Buffer.alloc(2);
    buffer.writeUInt16LE(value, 0);
    return buffer;
  }

  private u64(value: bigint): Buffer {
    const buffer = Buffer.alloc(8);
    buffer.writeBigUInt64LE(value, 0);
    return buffer;
  }

  private i64(value: bigint): Buffer {
    const buffer = Buffer.alloc(8);
    buffer.writeBigInt64LE(value, 0);
    return buffer;
  }

  private optionPubkey(pubkey: PublicKey | null): Buffer {
    return pubkey
      ? Buffer.concat([Buffer.from([1]), pubkey.toBuffer()])
      : Buffer.from([0]);
  }

  private feePolicyBuffer(policy: {
    providerBps: number;
    platformBps: number;
    burnOrBuybackBps: number;
    evaluatorBps: number;
  }): Buffer {
    return Buffer.concat([
      this.u16(policy.providerBps),
      this.u16(policy.platformBps),
      this.u16(policy.burnOrBuybackBps),
      this.u16(policy.evaluatorBps),
    ]);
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
        `ACP fee policy must sum to 10000 bps, got ${total}`
      );
    }
  }

  private toTokenAmount(amount: number, decimals: number): bigint {
    return BigInt(Math.round(amount * Math.pow(10, decimals)));
  }

  private async createMemoTransaction(
    signer: PublicKey,
    memo: string
  ): Promise<string> {
    const connection = this.getConnection();
    const transaction = new Transaction({
      feePayer: signer,
      recentBlockhash: (await connection.getLatestBlockhash("confirmed"))
        .blockhash,
    }).add(
      new TransactionInstruction({
        programId: MEMO_PROGRAM_ID,
        keys: [{ pubkey: signer, isSigner: true, isWritable: false }],
        data: Buffer.from(memo, "utf8"),
      })
    );

    return transaction
      .serialize({ requireAllSignatures: false, verifySignatures: false })
      .toString("base64");
  }

  private async createTransaction(
    feePayer: PublicKey,
    instructions: TransactionInstruction[]
  ): Promise<string> {
    const connection = this.getConnection();
    const transaction = new Transaction({
      feePayer,
      recentBlockhash: (await connection.getLatestBlockhash("confirmed"))
        .blockhash,
    }).add(...instructions);

    return transaction
      .serialize({ requireAllSignatures: false, verifySignatures: false })
      .toString("base64");
  }

  private resolveBuybackExecutorKeypair(expectedWallet?: string): Keypair {
    const privateKey =
      process.env.ACP_BUYBACK_EXECUTOR_PRIVATE_KEY ||
      process.env.ACP_BUYBACK_EXECUTOR_SECRET_KEY ||
      process.env.PLATFORM_PRIVATE_KEY;
    if (!privateKey) {
      throw new BadRequestException(
        "ACP_BUYBACK_EXECUTOR_PRIVATE_KEY or PLATFORM_PRIVATE_KEY is required"
      );
    }

    const keypair = Keypair.fromSecretKey(this.parseSecretKey(privateKey));
    if (expectedWallet && keypair.publicKey.toBase58() !== expectedWallet) {
      throw new BadRequestException(
        "ACP buyback executor private key does not match executorWallet"
      );
    }
    return keypair;
  }

  private parseSecretKey(value: string): Uint8Array {
    const trimmed = value.trim();
    try {
      if (trimmed.startsWith("[")) {
        return Uint8Array.from(JSON.parse(trimmed));
      }
      if (trimmed.includes(",")) {
        return Uint8Array.from(trimmed.split(",").map((item) => Number(item.trim())));
      }
      return new Uint8Array(bs58.decode(trimmed));
    } catch (error) {
      throw new BadRequestException("Invalid ACP buyback executor private key");
    }
  }

  private async signSendAndConfirmTransaction(
    connection: Connection,
    transactionBase64: string,
    signer: Keypair
  ): Promise<string> {
    const transaction = Transaction.from(Buffer.from(transactionBase64, "base64"));
    transaction.partialSign(signer);
    const signature = await connection.sendRawTransaction(transaction.serialize(), {
      skipPreflight: false,
      preflightCommitment: "confirmed",
    });
    await connection.confirmTransaction(signature, "confirmed");
    const status = await connection.getSignatureStatus(signature, {
      searchTransactionHistory: true,
    });
    if (status.value?.err) {
      throw new BadRequestException(
        `ACP buyback transaction failed: ${JSON.stringify(status.value.err)}`
      );
    }
    return signature;
  }

  private async readTokenAccountAmount(
    connection: Connection,
    tokenAccount: PublicKey
  ): Promise<bigint> {
    try {
      const account = await getAccount(connection, tokenAccount);
      return account.amount;
    } catch {
      return 0n;
    }
  }

  private solanaExplorerUrl(txHash: string) {
    return `https://explorer.solana.com/tx/${txHash}?cluster=devnet`;
  }

  private getTokenBalanceChanges(meta: any) {
    const preBalances = Array.isArray(meta?.preTokenBalances)
      ? meta.preTokenBalances
      : [];
    const postBalances = Array.isArray(meta?.postTokenBalances)
      ? meta.postTokenBalances
      : [];
    const accountIndexes = new Set<number>();
    preBalances.forEach((balance: any) =>
      accountIndexes.add(Number(balance.accountIndex))
    );
    postBalances.forEach((balance: any) =>
      accountIndexes.add(Number(balance.accountIndex))
    );

    return Array.from(accountIndexes)
      .sort((a, b) => a - b)
      .map((accountIndex) => {
        const pre = preBalances.find(
          (balance: any) => Number(balance.accountIndex) === accountIndex
        );
        const post = postBalances.find(
          (balance: any) => Number(balance.accountIndex) === accountIndex
        );
        const decimals = Number(
          post?.uiTokenAmount?.decimals ?? pre?.uiTokenAmount?.decimals ?? 0
        );
        const preAmount = String(pre?.uiTokenAmount?.amount ?? "0");
        const postAmount = String(post?.uiTokenAmount?.amount ?? "0");
        const deltaAmount = (BigInt(postAmount) - BigInt(preAmount)).toString();
        const divisor = Math.pow(10, decimals);

        return {
          accountIndex,
          mint: String(post?.mint ?? pre?.mint ?? ""),
          owner: post?.owner ?? pre?.owner,
          programId: post?.programId ?? pre?.programId,
          preAmount,
          postAmount,
          deltaAmount,
          decimals,
          uiDelta: divisor > 0 ? Number(deltaAmount) / divisor : Number(deltaAmount),
        };
      });
  }

  private getSolBalanceChanges(accountKeys: any[], meta: any) {
    const preBalances = Array.isArray(meta?.preBalances) ? meta.preBalances : [];
    const postBalances = Array.isArray(meta?.postBalances) ? meta.postBalances : [];

    return accountKeys
      .map((key, accountIndex) => {
        const preLamports = Number(preBalances[accountIndex] ?? 0);
        const postLamports = Number(postBalances[accountIndex] ?? 0);
        return {
          accountIndex,
          pubkey: key.pubkey,
          preLamports,
          postLamports,
          deltaLamports: postLamports - preLamports,
        };
      })
      .filter((change) => change.deltaLamports !== 0);
  }

  private getConnection(): Connection {
    return new Connection(this.rpcUrl, "confirmed");
  }

  private async uploadToS3(data: Record<string, any>): Promise<string> {
    const [err, uri] = (await this.s3Client.uploadImageToS3(data)).intoTuple();
    if (err || !uri) {
      throw new BadRequestException(`S3 upload failed: ${err?.message}`);
    }
    return uri;
  }

  private async verifyRegistration(
    umi: any,
    assetAddress: string
  ): Promise<boolean> {
    try {
      const pda = findAgentIdentityV1Pda(umi as any, {
        asset: publicKey(assetAddress) as any,
      });
      const identity = await safeFetchAgentIdentityV1(umi as any, pda as any);
      return identity !== null;
    } catch {
      return false;
    }
  }

  private addUmiBuilder(builder: any, instruction: any): any {
    if (instruction?.items && Array.isArray(instruction.items)) {
      for (const item of instruction.items) {
        builder = builder.add(item);
      }
      return builder;
    }
    return builder.add(instruction);
  }

  private pdaToString(pda: any): string {
    if (Array.isArray(pda)) return pda[0].toString();
    return pda.toString();
  }

  private buildAgentNftMetadata(
    dto: AcpCreateAgentDto,
    imageUrl: string,
    creatorAddress: string
  ) {
    return {
      name: dto.name,
      symbol: "IDOL-AGENT",
      description:
        dto.bio ||
        `${dto.name} is an Idolly ACP agent identity on Solana devnet.`,
      image: imageUrl,
      external_url: `${IDOLLY_API_BASE}/agent-commerce/agents/${dto.slug}`,
      attributes: [
        { trait_type: "Platform", value: "IdollyAI" },
        { trait_type: "Protocol", value: "ACP" },
        { trait_type: "Token Binding", value: "TOKEN_UNLINKED" },
        { trait_type: "Network", value: "Solana Devnet" },
      ],
      collection: { name: "IdollyAI Agent Registry", family: "IDOL" },
      properties: {
        files: [{ uri: imageUrl, type: "image/png" }],
        category: "image",
        creators: [{ address: creatorAddress, share: 100 }],
      },
    };
  }

  private buildStandaloneRegistrationDocument(params: {
    dto: AcpCreateAgentDto;
    imageUrl: string;
    agentAsset: string;
    agentIdentityPda: string;
    agentWalletPda: string;
    collectionAddress: string;
  }) {
    const { dto, imageUrl, agentAsset, agentIdentityPda, agentWalletPda } =
      params;
    const services = dto.services?.length
      ? dto.services
      : ["conversation", "content-creation", "agent-commerce"];

    return {
      type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
      name: dto.name,
      description:
        dto.bio ||
        `${dto.name} is an Idolly ACP standalone agent. A Meteora DBC utility token can be linked after creation.`,
      image: imageUrl,
      active: true,
      registrations: [
        { agentId: agentAsset, agentRegistry: "solana:devnet:metaplex" },
      ],
      services: services.map((service) => ({
        name: service,
        endpoint: `${IDOLLY_API_BASE}/agent-commerce/agents/${dto.slug}`,
        version: APP_VERSION,
      })),
      supportedTrust: ["reputation", "crypto-economic", "usdc-escrow"],
      creator: {
        wallet: dto.creatorWallet || null,
        role: "agent-creator",
      },
      extensions: {
        idolly: {
          version: APP_VERSION,
          platform: "idolly.ai",
          slug: dto.slug,
          collectionAddress: params.collectionAddress,
          registeredAt: new Date().toISOString(),
          tokenBindingStatus: "TOKEN_UNLINKED",
        },
        agentIdentity: {
          agentAsset,
          agentIdentityPda,
          agentWalletPda,
          walletType: "mpl-core-asset-signer-pda",
        },
        commerce: {
          protocol: "idolly-acp",
          paymentAsset: "USDC",
          network: "solana-devnet",
          requiresLinkedUtilityToken: true,
        },
      },
    };
  }
}
