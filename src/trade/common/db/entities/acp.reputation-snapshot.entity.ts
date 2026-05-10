import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('agent_reputation_snapshots')
@Index('idx_agent_rep_snapshot_public_id', ['publicId'], { unique: true })
@Index('idx_agent_rep_snapshot_profile', ['providerProfileId'])
@Index('idx_agent_rep_snapshot_agent_asset', ['metaplexAgentAsset'])
@Index('idx_agent_rep_snapshot_token', ['linkedTokenMint'])
export class AcpReputationSnapshotEntity {
  @PrimaryGeneratedColumn({ name: 'id' })
  id: number;

  @Column({ name: 'public_id', type: 'varchar', length: 90, unique: true })
  publicId: string;

  @Column({ name: 'provider_profile_id', type: 'varchar', length: 90 })
  providerProfileId: string;

  @Column({ name: 'metaplex_agent_asset', type: 'varchar', length: 64 })
  metaplexAgentAsset: string;

  @Column({ name: 'linked_token_mint', type: 'varchar', length: 64 })
  linkedTokenMint: string;

  @Column({ name: 'score', type: 'decimal', precision: 12, scale: 4 })
  score: string;

  @Column({ name: 'grade', type: 'varchar', length: 12 })
  grade: string;

  @Column({ name: 'jobs_completed', type: 'int', default: 0 })
  jobsCompleted: number;

  @Column({
    name: 'total_usdc_settled',
    type: 'decimal',
    precision: 20,
    scale: 6,
    default: '0',
  })
  totalUsdcSettled: string;

  @Column({ name: 'success_rate', type: 'decimal', precision: 8, scale: 4 })
  successRate: string;

  @Column({ name: 'refund_rate', type: 'decimal', precision: 8, scale: 4 })
  refundRate: string;

  @Column({ name: 'dispute_rate', type: 'decimal', precision: 8, scale: 4 })
  disputeRate: string;

  @Column({ name: 'evaluator_pass_rate', type: 'decimal', precision: 8, scale: 4 })
  evaluatorPassRate: string;

  @Column({ name: 'avg_delivery_seconds', type: 'int', default: 0 })
  avgDeliverySeconds: number;

  @Column({ name: 'snapshot_hash', type: 'varchar', length: 120, nullable: true })
  snapshotHash: string | null;

  @Column({ name: 'proof_tx', type: 'varchar', length: 100, nullable: true })
  proofTx: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
