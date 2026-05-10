import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum AcpJobStatus {
  PENDING = 'PENDING',
  FUNDED = 'FUNDED',
  RUNNING = 'RUNNING',
  SUBMITTED = 'SUBMITTED',
  EVALUATING = 'EVALUATING',
  APPROVED = 'APPROVED',
  RELEASED = 'RELEASED',
  REJECTED = 'REJECTED',
  REFUNDED = 'REFUNDED',
  EXPIRED = 'EXPIRED',
  DISPUTED = 'DISPUTED',
}

@Entity('acp_job')
@Index('idx_acp_job_public_id', ['publicId'], { unique: true })
@Index('idx_acp_job_offering', ['offeringPublicId'])
@Index('idx_acp_job_buyer_user', ['buyerUserId'])
@Index('idx_acp_job_provider_user', ['providerUserId'])
@Index('idx_acp_job_provider_profile', ['providerProfileId'])
@Index('idx_acp_job_status', ['status'])
@Index('idx_acp_job_idempotency', [
  'offeringPublicId',
  'buyerWallet',
  'idempotencyKey',
])
@Index('idx_acp_job_deadline', ['deadlineUnix'])
export class AcpJobEntity {
  @PrimaryGeneratedColumn({ name: 'id' })
  id: number;

  @Column({ name: 'public_id', type: 'varchar', length: 90, unique: true })
  publicId: string;

  @Column({ name: 'offering_public_id', type: 'varchar', length: 90 })
  offeringPublicId: string;

  @Column({ name: 'buyer_user_id', type: 'int', nullable: true })
  buyerUserId: number | null;

  @Column({ name: 'buyer_wallet', type: 'varchar', length: 64 })
  buyerWallet: string;

  @Column({
    name: 'idempotency_key',
    type: 'varchar',
    length: 120,
    nullable: true,
  })
  idempotencyKey: string | null;

  @Column({ name: 'provider_user_id', type: 'int' })
  providerUserId: number;

  @Column({
    name: 'provider_profile_id',
    type: 'varchar',
    length: 90,
    nullable: true,
  })
  providerProfileId: string | null;

  @Column({ name: 'provider_agent_asset', type: 'varchar', length: 64 })
  providerAgentAsset: string;

  @Column({ name: 'linked_token_mint', type: 'varchar', length: 64 })
  linkedTokenMint: string;

  @Column({ name: 'linked_token_symbol', type: 'varchar', length: 20 })
  linkedTokenSymbol: string;

  @Column({ name: 'deadline_unix', type: 'bigint', nullable: true })
  deadlineUnix: number | null;

  @Column({ name: 'input', type: 'simple-json', nullable: true })
  input: Record<string, any> | null;

  @Column({
    name: 'status',
    type: 'enum',
    enum: AcpJobStatus,
    default: AcpJobStatus.PENDING,
  })
  status: AcpJobStatus;

  @Column({ name: 'quote', type: 'simple-json' })
  quote: Record<string, any>;

  @Column({ name: 'escrow', type: 'simple-json', nullable: true })
  escrow: Record<string, any> | null;

  @Column({ name: 'run', type: 'simple-json', nullable: true })
  run: Record<string, any> | null;

  @Column({ name: 'evaluation', type: 'simple-json', nullable: true })
  evaluation: Record<string, any> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
