import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('acp_job_event')
@Index('idx_acp_job_event_public_id', ['publicId'], { unique: true })
@Index('idx_acp_job_event_job', ['jobPublicId'])
@Index('idx_acp_job_event_type', ['eventType'])
@Index('idx_acp_job_event_tx_hash', ['txHash'])
export class AcpJobEventEntity {
  @PrimaryGeneratedColumn({ name: 'id' })
  id: number;

  @Column({ name: 'public_id', type: 'varchar', length: 90, unique: true })
  publicId: string;

  @Column({ name: 'job_public_id', type: 'varchar', length: 90 })
  jobPublicId: string;

  @Column({ name: 'event_type', type: 'varchar', length: 60 })
  eventType: string;

  @Column({ name: 'actor_user_id', type: 'int', nullable: true })
  actorUserId: number | null;

  @Column({ name: 'actor_wallet', type: 'varchar', length: 64, nullable: true })
  actorWallet: string | null;

  @Column({
    name: 'previous_status',
    type: 'varchar',
    length: 40,
    nullable: true,
  })
  previousStatus: string | null;

  @Column({ name: 'next_status', type: 'varchar', length: 40, nullable: true })
  nextStatus: string | null;

  @Column({ name: 'tx_hash', type: 'varchar', length: 100, nullable: true })
  txHash: string | null;

  @Column({ name: 'metadata', type: 'simple-json', nullable: true })
  metadata: Record<string, any> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
