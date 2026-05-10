import { BadRequestException, Logger } from "@nestjs/common";
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import { AcpWalletService } from "./acp-wallet.service";

function publicKey() {
  return Keypair.generate().publicKey.toBase58();
}

function buildService(env: Record<string, string | undefined> = {}) {
  const previousEnv = { ...process.env };
  Object.entries(env).forEach(([key, value]) => {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  });

  const service = new AcpWalletService(
    new Logger("AcpWalletServiceSpec"),
    { uploadImageToS3: jest.fn() } as any,
    {} as any
  );
  (service as any).getConnection = jest.fn(() => ({
    getLatestBlockhash: jest.fn().mockResolvedValue({
      blockhash: PublicKey.default.toBase58(),
      lastValidBlockHeight: 1,
    }),
  }));

  return {
    service,
    restoreEnv: () => {
      process.env = previousEnv;
    },
  };
}

function decodeTransaction(serialized?: string) {
  expect(serialized).toBeDefined();
  return Transaction.from(Buffer.from(serialized!, "base64"));
}

function escrowConfigAccountData(params: {
  authority: string;
  usdcMint: string;
  platformTreasury: string;
  buybackVault: string;
}) {
  return Buffer.concat([
    Buffer.alloc(8),
    new PublicKey(params.authority).toBuffer(),
    new PublicKey(params.usdcMint).toBuffer(),
    new PublicKey(params.platformTreasury).toBuffer(),
    new PublicKey(params.buybackVault).toBuffer(),
    Buffer.alloc(8),
    Buffer.from([0, 1]),
  ]);
}

describe("AcpWalletService escrow transaction builders", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("returns a deploy-required response when the escrow program id is missing", async () => {
    const { service, restoreEnv } = buildService({
      ACP_ESCROW_PROGRAM_ID: undefined,
      ACP_DEVNET_USDC_MINT: publicKey(),
    });
    try {
      const response = await service.createEscrowFundTransaction({
        jobId: "acp_job_1",
        walletAddress: publicKey(),
      });

      expect(response.success).toBe(false);
      expect(response.requiresProgramDeploy).toBe(true);
      expect(response.transaction).toBeUndefined();
      expect(response.message).toContain("Deploy idolly-acp-escrow");
    } finally {
      restoreEnv();
    }
  });

  it("builds initialize_config with configured treasury, buyback vault, and fee policy", async () => {
    const programId = publicKey();
    const usdcMint = publicKey();
    const authorityWallet = publicKey();
    const platformTreasury = publicKey();
    const buybackVault = publicKey();
    const { service, restoreEnv } = buildService({
      ACP_ESCROW_PROGRAM_ID: programId,
      ACP_DEVNET_USDC_MINT: usdcMint,
      ACP_PLATFORM_TREASURY_WALLET: platformTreasury,
      ACP_BUYBACK_VAULT_WALLET: buybackVault,
    });
    try {
      const response = await service.createEscrowInitializeConfigTransaction({
        authorityWallet,
        providerBps: 8000,
        platformBps: 1000,
        burnOrBuybackBps: 1000,
        evaluatorBps: 0,
      });
      const transaction = decodeTransaction(response.transaction);

      expect(response.success).toBe(true);
      expect(response.requiresProgramDeploy).toBe(false);
      expect(response.programId).toBe(programId);
      expect(response.accounts).toEqual(
        expect.objectContaining({
          platformTreasury,
          buybackVault,
          usdcMint,
          feePayer: authorityWallet,
        })
      );
      expect(transaction.instructions).toHaveLength(1);
      expect(transaction.instructions[0].programId.toBase58()).toBe(programId);
      expect(transaction.instructions[0].data).toHaveLength(16);
    } finally {
      restoreEnv();
    }
  });

  it("rejects escrow fee policies that do not sum to 10000 bps", async () => {
    const { service, restoreEnv } = buildService({
      ACP_ESCROW_PROGRAM_ID: publicKey(),
      ACP_DEVNET_USDC_MINT: publicKey(),
    });
    try {
      await expect(
        service.createEscrowInitializeConfigTransaction({
          authorityWallet: publicKey(),
          providerBps: 8000,
          platformBps: 1000,
          burnOrBuybackBps: 500,
          evaluatorBps: 0,
        })
      ).rejects.toThrow(BadRequestException);
    } finally {
      restoreEnv();
    }
  });

  it("builds approve_job with idempotent destination USDC ATA creation", async () => {
    const programId = publicKey();
    const usdcMint = publicKey();
    const evaluatorWallet = publicKey();
    const providerWallet = publicKey();
    const platformTreasury = publicKey();
    const buybackVault = publicKey();
    const { service, restoreEnv } = buildService({
      ACP_ESCROW_PROGRAM_ID: programId,
      ACP_DEVNET_USDC_MINT: usdcMint,
      ACP_PLATFORM_TREASURY_WALLET: platformTreasury,
      ACP_BUYBACK_VAULT_WALLET: buybackVault,
    });
    try {
      const response = await service.createEscrowApproveTransaction({
        jobId: "acp_job_1",
        walletAddress: evaluatorWallet,
        evaluatorWallet,
        providerWallet,
      });
      const transaction = decodeTransaction(response.transaction);

      expect(response.success).toBe(true);
      expect(response.accounts).toEqual(
        expect.objectContaining({
          providerAta: expect.any(String),
          platformAta: expect.any(String),
          buybackAta: expect.any(String),
          evaluatorAta: expect.any(String),
          feePayer: evaluatorWallet,
          usdcMint,
        })
      );
      expect(transaction.instructions).toHaveLength(5);
      expect(transaction.instructions[4].programId.toBase58()).toBe(programId);
    } finally {
      restoreEnv();
    }
  });

  it("uses on-chain escrow config owners for approve_job destinations", async () => {
    const programId = publicKey();
    const usdcMint = publicKey();
    const evaluatorWallet = publicKey();
    const providerWallet = publicKey();
    const chainPlatformTreasury = publicKey();
    const chainBuybackVault = publicKey();
    const { service, restoreEnv } = buildService({
      ACP_ESCROW_PROGRAM_ID: programId,
      ACP_DEVNET_USDC_MINT: usdcMint,
      ACP_PLATFORM_TREASURY_WALLET: publicKey(),
      ACP_BUYBACK_VAULT_WALLET: publicKey(),
    });
    (service as any).getConnection = jest.fn(() => ({
      getLatestBlockhash: jest.fn().mockResolvedValue({
        blockhash: PublicKey.default.toBase58(),
        lastValidBlockHeight: 1,
      }),
      getAccountInfo: jest.fn().mockResolvedValue({
        owner: new PublicKey(programId),
        data: escrowConfigAccountData({
          authority: evaluatorWallet,
          usdcMint,
          platformTreasury: chainPlatformTreasury,
          buybackVault: chainBuybackVault,
        }),
      }),
    }));

    try {
      const response = await service.createEscrowApproveTransaction({
        jobId: "acp_job_1",
        walletAddress: evaluatorWallet,
        evaluatorWallet,
        providerWallet,
      });

      expect(response.accounts).toEqual(
        expect.objectContaining({
          platformTreasury: chainPlatformTreasury,
          buybackVault: chainBuybackVault,
          escrowConfigSource: "chain",
        })
      );
    } finally {
      restoreEnv();
    }
  });
});
