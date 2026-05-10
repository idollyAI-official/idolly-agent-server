import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum AcpHandlerVersionStatus {
  VALIDATED = 'VALIDATED',
  PUBLISHED = 'PUBLISHED',
  RETIRED = 'RETIRED',
}

@Entity('acp_handler_version')
@Index('idx_acp_handler_version_public_id', ['publicId'], { unique: true })
@Index('idx_acp_handler_version_id', ['handlerVersionId'], { unique: true })
@Index('idx_acp_handler_version_offering', ['offeringPublicId'])
@Index('idx_acp_handler_version_agent', ['agentPublicId'])
export class AcpHandlerVersionEntity {
  @PrimaryGeneratedColumn({ name: 'id' })
  id: number;

  @Column({ name: 'public_id', type: 'varchar', length: 90, unique: true })
  publicId: string;

  @Column({
    name: 'handler_version_id',
    type: 'varchar',
    length: 100,
    unique: true,
  })
  handlerVersionId: string;

  @Column({ name: 'offering_public_id', type: 'varchar', length: 90 })
  offeringPublicId: string;

  @Column({ name: 'agent_public_id', type: 'varchar', length: 80 })
  agentPublicId: string;

  @Column({ name: 'provider_user_id', type: 'int' })
  providerUserId: number;

  @Column({ name: 'artifact_uri', type: 'varchar', length: 500 })
  artifactUri: string;

  @Column({ name: 'artifact_hash', type: 'varchar', length: 120 })
  artifactHash: string;

  @Column({ name: 'language', type: 'varchar', length: 30, default: 'PYTHON' })
  language: string;

  @Column({
    name: 'status',
    type: 'enum',
    enum: AcpHandlerVersionStatus,
    default: AcpHandlerVersionStatus.PUBLISHED,
  })
  status: AcpHandlerVersionStatus;

  @Column({ name: 'input_schema', type: 'simple-json', nullable: true })
  inputSchema: Record<string, any> | null;

  @Column({ name: 'output_preview', type: 'simple-json', nullable: true })
  outputPreview: Record<string, any> | null;

  @Column({ name: 'metadata', type: 'simple-json', nullable: true })
  metadata: Record<string, any> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
