import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum AcpFeePolicyStatus {
  DRAFT = 'DRAFT',
  ACTIVE = 'ACTIVE',
  RETIRED = 'RETIRED',
}

@Entity('acp_fee_policy')
@Index('idx_acp_fee_policy_public_id', ['publicId'], { unique: true })
@Index('idx_acp_fee_policy_key_version', ['policyKey', 'version'], {
  unique: true,
})
@Index('idx_acp_fee_policy_active', ['network', 'status', 'effectiveFrom'])
export class AcpFeePolicyEntity {
  @PrimaryGeneratedColumn({ name: 'id' })
  id: number;

  @Column({ name: 'public_id', type: 'varchar', length: 90, unique: true })
  publicId: string;

  @Column({ name: 'policy_key', type: 'varchar', length: 80 })
  policyKey: string;

  @Column({ name: 'version', type: 'int' })
  version: number;

  @Column({
    name: 'network',
    type: 'varchar',
    length: 40,
    default: 'solana-devnet',
  })
  network: string;

  @Column({
    name: 'status',
    type: 'enum',
    enum: AcpFeePolicyStatus,
    default: AcpFeePolicyStatus.DRAFT,
  })
  status: AcpFeePolicyStatus;

  @Column({ name: 'provider_bps', type: 'int' })
  providerBps: number;

  @Column({ name: 'platform_bps', type: 'int' })
  platformBps: number;

  @Column({ name: 'burn_or_buyback_bps', type: 'int' })
  burnOrBuybackBps: number;

  @Column({ name: 'evaluator_bps', type: 'int', default: 0 })
  evaluatorBps: number;

  @Column({ name: 'effective_from', type: 'datetime' })
  effectiveFrom: Date;

  @Column({ name: 'effective_until', type: 'datetime', nullable: true })
  effectiveUntil: Date | null;

  @Column({ name: 'metadata', type: 'simple-json', nullable: true })
  metadata: Record<string, any> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
