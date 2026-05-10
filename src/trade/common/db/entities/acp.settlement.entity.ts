import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum AcpSettlementStatus {
  PREPARED = 'PREPARED',
  CONFIRMED = 'CONFIRMED',
  FAILED = 'FAILED',
}

export enum AcpSettlementType {
  RELEASE = 'RELEASE',
  REFUND = 'REFUND',
  CANCEL_EXPIRED = 'CANCEL_EXPIRED',
}

@Entity('acp_settlement')
@Index('idx_acp_settlement_public_id', ['publicId'], { unique: true })
@Index('idx_acp_settlement_job', ['jobPublicId'])
@Index('idx_acp_settlement_status', ['status'])
@Index('idx_acp_settlement_tx_hash', ['txHash'])
export class AcpSettlementEntity {
  @PrimaryGeneratedColumn({ name: 'id' })
  id: number;

  @Column({ name: 'public_id', type: 'varchar', length: 90, unique: true })
  publicId: string;

  @Column({ name: 'job_public_id', type: 'varchar', length: 90 })
  jobPublicId: string;

  @Column({
    name: 'settlement_type',
    type: 'enum',
    enum: AcpSettlementType,
  })
  settlementType: AcpSettlementType;

  @Column({
    name: 'status',
    type: 'enum',
    enum: AcpSettlementStatus,
    default: AcpSettlementStatus.PREPARED,
  })
  status: AcpSettlementStatus;

  @Column({ name: 'total_usdc', type: 'decimal', precision: 20, scale: 6 })
  totalUsdc: string;

  @Column({
    name: 'provider_amount_usdc',
    type: 'decimal',
    precision: 20,
    scale: 6,
  })
  providerAmountUsdc: string;

  @Column({
    name: 'platform_amount_usdc',
    type: 'decimal',
    precision: 20,
    scale: 6,
  })
  platformAmountUsdc: string;

  @Column({
    name: 'buyback_amount_usdc',
    type: 'decimal',
    precision: 20,
    scale: 6,
  })
  buybackAmountUsdc: string;

  @Column({
    name: 'evaluator_amount_usdc',
    type: 'decimal',
    precision: 20,
    scale: 6,
  })
  evaluatorAmountUsdc: string;

  @Column({ name: 'tx_hash', type: 'varchar', length: 100, nullable: true })
  txHash: string | null;

  @Column({ name: 'fee_policy', type: 'simple-json', nullable: true })
  feePolicy: Record<string, any> | null;

  @Column({ name: 'metadata', type: 'simple-json', nullable: true })
  metadata: Record<string, any> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
