import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum AcpExecutionDelegationStatus {
  ISSUED = 'ISSUED',
  USED = 'USED',
  EXPIRED = 'EXPIRED',
  REVOKED = 'REVOKED',
}

@Entity('acp_agent_execution_delegation')
@Index('idx_acp_execution_delegation_public_id', ['publicId'], { unique: true })
@Index('idx_acp_execution_delegation_job', ['jobPublicId'])
@Index('idx_acp_execution_delegation_run', ['runId'])
@Index('idx_acp_execution_delegation_grant_hash', ['grantHash'])
export class AcpAgentExecutionDelegationEntity {
  @PrimaryGeneratedColumn({ name: 'id' })
  id: number;

  @Column({ name: 'public_id', type: 'varchar', length: 90, unique: true })
  publicId: string;

  @Column({ name: 'job_public_id', type: 'varchar', length: 90 })
  jobPublicId: string;

  @Column({ name: 'run_id', type: 'varchar', length: 90 })
  runId: string;

  @Column({ name: 'offering_public_id', type: 'varchar', length: 90 })
  offeringPublicId: string;

  @Column({ name: 'provider_agent_asset', type: 'varchar', length: 64 })
  providerAgentAsset: string;

  @Column({ name: 'linked_token_mint', type: 'varchar', length: 64 })
  linkedTokenMint: string;

  @Column({
    name: 'handler_version_id',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  handlerVersionId: string | null;

  @Column({ name: 'artifact_hash', type: 'varchar', length: 120 })
  artifactHash: string;

  @Column({ name: 'price_snapshot_hash', type: 'varchar', length: 100 })
  priceSnapshotHash: string;

  @Column({ name: 'grant_hash', type: 'varchar', length: 100 })
  grantHash: string;

  @Column({ name: 'expires_at', type: 'datetime' })
  expiresAt: Date;

  @Column({
    name: 'status',
    type: 'enum',
    enum: AcpExecutionDelegationStatus,
    default: AcpExecutionDelegationStatus.ISSUED,
  })
  status: AcpExecutionDelegationStatus;

  @Column({ name: 'metadata', type: 'simple-json', nullable: true })
  metadata: Record<string, any> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
