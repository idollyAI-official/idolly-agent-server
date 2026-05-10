import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { AcpAgentTokenBindingStatus } from './acp.agent-profile.entity';

@Entity('acp_agent_token_binding')
@Index('idx_acp_binding_public_id', ['publicId'], { unique: true })
@Index('idx_acp_binding_agent_active', ['agentPublicId', 'status'])
@Index('idx_acp_binding_token_active', ['tokenMint', 'status'])
export class AcpAgentTokenBindingEntity {
  @PrimaryGeneratedColumn({ name: 'id' })
  id: number;

  @Column({ name: 'public_id', type: 'varchar', length: 90, unique: true })
  publicId: string;

  @Column({ name: 'agent_public_id', type: 'varchar', length: 80 })
  agentPublicId: string;

  @Column({ name: 'agent_asset', type: 'varchar', length: 64 })
  agentAsset: string;

  @Column({ name: 'token_mint', type: 'varchar', length: 64 })
  tokenMint: string;

  @Column({ name: 'token_symbol', type: 'varchar', length: 20 })
  tokenSymbol: string;

  @Column({ name: 'dbc_pool_address', type: 'varchar', length: 64 })
  dbcPoolAddress: string;

  @Column({ name: 'damm_pool_address', type: 'varchar', length: 64, nullable: true })
  dammPoolAddress: string | null;

  @Column({ name: 'creator_wallet', type: 'varchar', length: 64 })
  creatorWallet: string;

  @Column({ name: 'agent_token_binding_pda', type: 'varchar', length: 64, nullable: true })
  agentTokenBindingPda: string | null;

  @Column({ name: 'binding_mode', type: 'varchar', length: 60 })
  bindingMode: string;

  @Column({ name: 'link_intent_transaction', type: 'longtext', nullable: true })
  linkIntentTransaction: string | null;

  @Column({ name: 'link_intent_tx_hash', type: 'varchar', length: 100, nullable: true })
  linkIntentTxHash: string | null;

  @Column({
    name: 'status',
    type: 'enum',
    enum: AcpAgentTokenBindingStatus,
    default: AcpAgentTokenBindingStatus.PENDING_LINK,
  })
  status: AcpAgentTokenBindingStatus;

  @Column({ name: 'verification', type: 'simple-json', nullable: true })
  verification: Record<string, boolean> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
