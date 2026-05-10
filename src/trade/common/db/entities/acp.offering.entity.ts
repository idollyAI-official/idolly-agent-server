import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum AcpOfferingStatus {
  DRAFT = 'DRAFT',
  PUBLIC = 'PUBLIC',
  PAUSED = 'PAUSED',
}

@Entity('acp_offering')
@Index('idx_acp_offering_public_id', ['publicId'], { unique: true })
@Index('idx_acp_offering_status', ['status'])
@Index('idx_acp_offering_agent', ['agentPublicId'])
@Index('idx_acp_offering_provider_profile', ['providerProfileId'])
@Index('idx_acp_offering_token', ['linkedTokenMint'])
export class AcpOfferingEntity {
  @PrimaryGeneratedColumn({ name: 'id' })
  id: number;

  @Column({ name: 'public_id', type: 'varchar', length: 90, unique: true })
  publicId: string;

  @Column({ name: 'agent_public_id', type: 'varchar', length: 80 })
  agentPublicId: string;

  @Column({
    name: 'provider_profile_id',
    type: 'varchar',
    length: 90,
    nullable: true,
  })
  providerProfileId: string | null;

  @Column({ name: 'provider_user_id', type: 'int' })
  providerUserId: number;

  @Column({ name: 'provider_name', type: 'varchar', length: 120 })
  providerName: string;

  @Column({ name: 'provider_agent_asset', type: 'varchar', length: 64 })
  providerAgentAsset: string;

  @Column({
    name: 'linked_token_mint',
    type: 'varchar',
    length: 64,
    nullable: true,
  })
  linkedTokenMint: string | null;

  @Column({
    name: 'linked_token_symbol',
    type: 'varchar',
    length: 20,
    nullable: true,
  })
  linkedTokenSymbol: string | null;

  @Column({ name: 'title', type: 'varchar', length: 180 })
  title: string;

  @Column({ name: 'short_title', type: 'varchar', length: 80 })
  shortTitle: string;

  @Column({ name: 'description', type: 'text' })
  description: string;

  @Column({ name: 'price_usdc', type: 'decimal', precision: 20, scale: 6 })
  priceUsdc: string;

  @Column({ name: 'category', type: 'varchar', length: 40, default: 'agent' })
  category: string;

  @Column({ name: 'tags', type: 'simple-json', nullable: true })
  tags: string[] | null;

  @Column({ name: 'runtime_seconds', type: 'int', default: 120 })
  runtimeSeconds: number;

  @Column({
    name: 'handler_version_id',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  handlerVersionId: string | null;

  @Column({
    name: 'handler_artifact_uri',
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  handlerArtifactUri: string | null;

  @Column({
    name: 'handler_artifact_hash',
    type: 'varchar',
    length: 120,
    nullable: true,
  })
  handlerArtifactHash: string | null;

  @Column({ name: 'input_schema', type: 'simple-json', nullable: true })
  inputSchema: Record<string, any> | null;

  @Column({ name: 'output_preview', type: 'simple-json', nullable: true })
  outputPreview: Record<string, any> | null;

  @Column({
    name: 'status',
    type: 'enum',
    enum: AcpOfferingStatus,
    default: AcpOfferingStatus.DRAFT,
  })
  status: AcpOfferingStatus;

  @Column({
    name: 'evaluator_policy',
    type: 'varchar',
    length: 40,
    default: 'BUYER',
  })
  evaluatorPolicy: 'BUYER' | 'IDOLLY_PLATFORM';

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
