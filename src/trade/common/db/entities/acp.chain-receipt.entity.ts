import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('acp_chain_receipt')
@Index('idx_acp_chain_receipt_public_id', ['publicId'], { unique: true })
@Index('idx_acp_chain_receipt_tx_hash', ['txHash'])
@Index('idx_acp_chain_receipt_subject', ['subjectType', 'subjectPublicId'])
@Index('idx_acp_chain_receipt_action', ['action'])
@Index(
  'idx_acp_chain_receipt_lookup',
  ['subjectType', 'subjectPublicId', 'action', 'txHash'],
  { unique: true },
)
export class AcpChainReceiptEntity {
  @PrimaryGeneratedColumn({ name: 'id' })
  id: number;

  @Column({ name: 'public_id', type: 'varchar', length: 90, unique: true })
  publicId: string;

  @Column({ name: 'subject_type', type: 'varchar', length: 40 })
  subjectType: string;

  @Column({ name: 'subject_public_id', type: 'varchar', length: 90 })
  subjectPublicId: string;

  @Column({ name: 'action', type: 'varchar', length: 60 })
  action: string;

  @Column({ name: 'tx_hash', type: 'varchar', length: 100 })
  txHash: string;

  @Column({ name: 'network', type: 'varchar', length: 40, default: 'solana-devnet' })
  network: string;

  @Column({ name: 'found', type: 'boolean', default: false })
  found: boolean;

  @Column({ name: 'successful', type: 'boolean', default: false })
  successful: boolean;

  @Column({ name: 'slot', type: 'bigint', nullable: true })
  slot: number | null;

  @Column({ name: 'confirmation_status', type: 'varchar', length: 40, nullable: true })
  confirmationStatus: string | null;

  @Column({ name: 'confirmations', type: 'int', nullable: true })
  confirmations: number | null;

  @Column({ name: 'block_time', type: 'bigint', nullable: true })
  blockTime: number | null;

  @Column({ name: 'fee', type: 'bigint', nullable: true })
  fee: number | null;

  @Column({ name: 'err', type: 'simple-json', nullable: true })
  err: Record<string, any> | null;

  @Column({ name: 'raw_receipt', type: 'simple-json', nullable: true })
  rawReceipt: Record<string, any> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
