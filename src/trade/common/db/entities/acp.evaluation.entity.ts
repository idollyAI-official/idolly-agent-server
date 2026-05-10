import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export enum AcpEvaluationDecision {
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

@Entity('acp_evaluation')
@Index('idx_acp_evaluation_public_id', ['publicId'], { unique: true })
@Index('idx_acp_evaluation_job', ['jobPublicId'])
@Index('idx_acp_evaluation_decision', ['decision'])
export class AcpEvaluationEntity {
  @PrimaryGeneratedColumn({ name: 'id' })
  id: number;

  @Column({ name: 'public_id', type: 'varchar', length: 90, unique: true })
  publicId: string;

  @Column({ name: 'job_public_id', type: 'varchar', length: 90 })
  jobPublicId: string;

  @Column({ name: 'evaluator_user_id', type: 'int', nullable: true })
  evaluatorUserId: number | null;

  @Column({
    name: 'evaluator_wallet',
    type: 'varchar',
    length: 64,
    nullable: true,
  })
  evaluatorWallet: string | null;

  @Column({
    name: 'decision',
    type: 'enum',
    enum: AcpEvaluationDecision,
  })
  decision: AcpEvaluationDecision;

  @Column({ name: 'score', type: 'int', nullable: true })
  score: number | null;

  @Column({ name: 'reason', type: 'text', nullable: true })
  reason: string | null;

  @Column({
    name: 'deliverable_hash',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  deliverableHash: string | null;

  @Column({
    name: 'submit_tx_hash',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  submitTxHash: string | null;

  @Column({ name: 'metadata', type: 'simple-json', nullable: true })
  metadata: Record<string, any> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
