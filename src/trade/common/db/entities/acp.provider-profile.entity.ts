import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum AcpProviderProfileStatus {
  DISCOVERED = 'DISCOVERED',
  ACTIVATED = 'ACTIVATED',
  SUSPENDED = 'SUSPENDED',
}

@Entity('acp_provider_profile')
@Index('idx_acp_provider_profile_public_id', ['publicId'], { unique: true })
@Index('idx_acp_provider_profile_owner', ['ownerUserId'])
@Index('idx_acp_provider_profile_agent_asset', ['metaplexAgentAsset'], {
  unique: true,
})
@Index('idx_acp_provider_profile_token_mint', ['linkedTokenMint'], {
  unique: true,
})
@Index('idx_acp_provider_profile_status', ['status'])
export class AcpProviderProfileEntity {
  @PrimaryGeneratedColumn({ name: 'id' })
  id: number;

  @Column({ name: 'public_id', type: 'varchar', length: 90, unique: true })
  publicId: string;

  @Column({ name: 'owner_user_id', type: 'int' })
  ownerUserId: number;

  @Column({
    name: 'agent_public_id',
    type: 'varchar',
    length: 80,
    nullable: true,
  })
  agentPublicId: string | null;

  @Column({ name: 'metaplex_agent_asset', type: 'varchar', length: 64 })
  metaplexAgentAsset: string;

  @Column({
    name: 'metaplex_agent_registry_id',
    type: 'varchar',
    length: 120,
    nullable: true,
  })
  metaplexAgentRegistryId: string | null;

  @Column({ name: 'linked_token_mint', type: 'varchar', length: 64 })
  linkedTokenMint: string;

  @Column({ name: 'token_symbol', type: 'varchar', length: 20 })
  tokenSymbol: string;

  @Column({ name: 'token_name', type: 'varchar', length: 120 })
  tokenName: string;

  @Column({ name: 'token_image', type: 'varchar', length: 600, nullable: true })
  tokenImage: string | null;

  @Column({ name: 'creator_wallet', type: 'varchar', length: 64 })
  creatorWallet: string;

  @Column({
    name: 'status',
    type: 'enum',
    enum: AcpProviderProfileStatus,
    default: AcpProviderProfileStatus.DISCOVERED,
  })
  status: AcpProviderProfileStatus;

  @Column({ name: 'services', type: 'simple-json', nullable: true })
  services: string[] | null;

  @Column({ name: 'activated_at', type: 'datetime', nullable: true })
  activatedAt: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
