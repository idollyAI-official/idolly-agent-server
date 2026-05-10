import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum AcpAgentTokenBindingStatus {
  TOKEN_UNLINKED = 'TOKEN_UNLINKED',
  PENDING_LINK = 'PENDING_LINK',
  LINKED = 'LINKED',
  SUPERSEDED = 'SUPERSEDED',
}

@Entity('acp_agent_profile')
@Index('idx_acp_agent_owner_slug', ['ownerUserId', 'slug'], { unique: true })
@Index('idx_acp_agent_asset', ['agentAsset'], { unique: true })
export class AcpAgentProfileEntity {
  @PrimaryGeneratedColumn({ name: 'id' })
  id: number;

  @Column({ name: 'public_id', type: 'varchar', length: 80, unique: true })
  publicId: string;

  @Column({ name: 'owner_user_id', type: 'int' })
  ownerUserId: number;

  @Column({ name: 'name', type: 'varchar', length: 120 })
  name: string;

  @Column({ name: 'slug', type: 'varchar', length: 140 })
  slug: string;

  @Column({ name: 'bio', type: 'text', nullable: true })
  bio: string | null;

  @Column({ name: 'image_url', type: 'varchar', length: 600, nullable: true })
  imageUrl: string | null;

  @Column({ name: 'services', type: 'simple-json', nullable: true })
  services: string[] | null;

  @Column({ name: 'agent_asset', type: 'varchar', length: 64 })
  agentAsset: string;

  @Column({ name: 'agent_identity_pda', type: 'varchar', length: 64 })
  agentIdentityPda: string;

  @Column({ name: 'agent_wallet_pda', type: 'varchar', length: 64 })
  agentWalletPda: string;

  @Column({
    name: 'registry_status',
    type: 'enum',
    enum: ['REGISTERED', 'PENDING', 'FAILED'],
    default: 'PENDING',
  })
  registryStatus: 'REGISTERED' | 'PENDING' | 'FAILED';

  @Column({
    name: 'token_binding_status',
    type: 'enum',
    enum: AcpAgentTokenBindingStatus,
    default: AcpAgentTokenBindingStatus.TOKEN_UNLINKED,
  })
  tokenBindingStatus: AcpAgentTokenBindingStatus;

  @Column({ name: 'registry_receipt', type: 'simple-json', nullable: true })
  registryReceipt: Record<string, any> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
