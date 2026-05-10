import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('agent_reputation_events')
@Index('idx_agent_rep_event_public_id', ['publicId'], { unique: true })
@Index('idx_agent_rep_event_profile', ['providerProfileId'])
@Index('idx_agent_rep_event_agent_asset', ['metaplexAgentAsset'])
@Index('idx_agent_rep_event_token', ['linkedTokenMint'])
@Index('idx_agent_rep_event_job', ['jobId'])
@Index('idx_agent_rep_event_type', ['eventType'])
export class AcpReputationEventEntity {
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

  @Column({ name: 'job_id', type: 'varchar', length: 90, nullable: true })
  jobId: string | null;

  @Column({ name: 'event_type', type: 'varchar', length: 60 })
  eventType: string;

  @Column({ name: 'score_delta', type: 'decimal', precision: 12, scale: 4 })
  scoreDelta: string;

  @Column({ name: 'weight', type: 'decimal', precision: 12, scale: 4 })
  weight: string;

  @Column({ name: 'evidence_uri', type: 'varchar', length: 500, nullable: true })
  evidenceUri: string | null;

  @Column({ name: 'evidence_hash', type: 'varchar', length: 120, nullable: true })
  evidenceHash: string | null;

  @Column({ name: 'actor_wallet', type: 'varchar', length: 64, nullable: true })
  actorWallet: string | null;

  @Column({ name: 'settlement_tx', type: 'varchar', length: 100, nullable: true })
  settlementTx: string | null;

  @Column({ name: 'metadata', type: 'simple-json', nullable: true })
  metadata: Record<string, any> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
