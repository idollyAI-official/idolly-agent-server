import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('acp_agent_registry_receipt')
@Index('idx_acp_registry_receipt_public_id', ['publicId'], { unique: true })
@Index('idx_acp_registry_receipt_agent', ['agentPublicId'])
@Index('idx_acp_registry_receipt_asset', ['agentAsset'])
export class AcpAgentRegistryReceiptEntity {
  @PrimaryGeneratedColumn({ name: 'id' })
  id: number;

  @Column({ name: 'public_id', type: 'varchar', length: 90, unique: true })
  publicId: string;

  @Column({ name: 'agent_public_id', type: 'varchar', length: 80 })
  agentPublicId: string;

  @Column({ name: 'agent_asset', type: 'varchar', length: 64 })
  agentAsset: string;

  @Column({ name: 'agent_identity_pda', type: 'varchar', length: 64 })
  agentIdentityPda: string;

  @Column({ name: 'agent_wallet_pda', type: 'varchar', length: 64 })
  agentWalletPda: string;

  @Column({ name: 'registry_status', type: 'varchar', length: 40 })
  registryStatus: string;

  @Column({
    name: 'registration_uri',
    type: 'varchar',
    length: 600,
    nullable: true,
  })
  registrationUri: string | null;

  @Column({
    name: 'nft_metadata_uri',
    type: 'varchar',
    length: 600,
    nullable: true,
  })
  nftMetadataUri: string | null;

  @Column({ name: 'source', type: 'varchar', length: 60 })
  source: string;

  @Column({ name: 'raw_receipt', type: 'simple-json', nullable: true })
  rawReceipt: Record<string, any> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
