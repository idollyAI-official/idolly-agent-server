import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum AcpBuybackBurnStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  SWAP_TX_READY = 'SWAP_TX_READY',
  SWAP_SUBMITTED = 'SWAP_SUBMITTED',
  BURN_TX_READY = 'BURN_TX_READY',
  BURN_SUBMITTED = 'BURN_SUBMITTED',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

@Entity('acp_buyback_burn')
@Index('idx_acp_buyback_public_id', ['publicId'], { unique: true })
@Index('idx_acp_buyback_job', ['jobPublicId'])
@Index('idx_acp_buyback_status', ['status'])
@Index('idx_acp_buyback_token', ['linkedTokenMint'])
export class AcpBuybackBurnEntity {
  @PrimaryGeneratedColumn({ name: 'id' })
  id: number;

  @Column({ name: 'public_id', type: 'varchar', length: 90, unique: true })
  publicId: string;

  @Column({ name: 'job_public_id', type: 'varchar', length: 90 })
  jobPublicId: string;

  @Column({ name: 'agent_public_id', type: 'varchar', length: 80 })
  agentPublicId: string;

  @Column({ name: 'provider_agent_asset', type: 'varchar', length: 64 })
  providerAgentAsset: string;

  @Column({ name: 'linked_token_mint', type: 'varchar', length: 64 })
  linkedTokenMint: string;

  @Column({ name: 'linked_token_symbol', type: 'varchar', length: 20 })
  linkedTokenSymbol: string;

  @Column({ name: 'amount_usdc', type: 'decimal', precision: 20, scale: 6 })
  amountUsdc: string;

  @Column({
    name: 'status',
    type: 'enum',
    enum: AcpBuybackBurnStatus,
    default: AcpBuybackBurnStatus.PENDING,
  })
  status: AcpBuybackBurnStatus;

  @Column({ name: 'swap_tx_hash', type: 'varchar', length: 100, nullable: true })
  swapTxHash: string | null;

  @Column({ name: 'burn_tx_hash', type: 'varchar', length: 100, nullable: true })
  burnTxHash: string | null;

  @Column({ name: 'error_message', type: 'text', nullable: true })
  errorMessage: string | null;

  @Column({ name: 'metadata', type: 'simple-json', nullable: true })
  metadata: Record<string, any> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
