import { InjectRepository, TypeOrmModuleOptions } from '@nestjs/typeorm';
import { EntityClassOrSchema } from '@nestjs/typeorm/dist/interfaces/entity-class-or-schema.type';
import { AcpAgentExecutionDelegationEntity } from '@src/common/db/entities/acp.agent-execution-delegation.entity';
import { AcpAgentProfileEntity } from '@src/common/db/entities/acp.agent-profile.entity';
import { AcpAgentRegistryReceiptEntity } from '@src/common/db/entities/acp.agent-registry-receipt.entity';
import { AcpAgentTokenBindingEntity } from '@src/common/db/entities/acp.agent-token-binding.entity';
import { AcpBuybackBurnEntity } from '@src/common/db/entities/acp.buyback-burn.entity';
import { AcpChainReceiptEntity } from '@src/common/db/entities/acp.chain-receipt.entity';
import { AcpEvaluationEntity } from '@src/common/db/entities/acp.evaluation.entity';
import { AcpFeePolicyEntity } from '@src/common/db/entities/acp.fee-policy.entity';
import { AcpHandlerVersionEntity } from '@src/common/db/entities/acp.handler-version.entity';
import { AcpJobEventEntity } from '@src/common/db/entities/acp.job-event.entity';
import { AcpJobEntity } from '@src/common/db/entities/acp.job.entity';
import { AcpOfferingEntity } from '@src/common/db/entities/acp.offering.entity';
import { AcpProviderProfileEntity } from '@src/common/db/entities/acp.provider-profile.entity';
import { AcpReputationEventEntity } from '@src/common/db/entities/acp.reputation-event.entity';
import { AcpReputationSnapshotEntity } from '@src/common/db/entities/acp.reputation-snapshot.entity';
import { AcpSettlementEntity } from '@src/common/db/entities/acp.settlement.entity';

export const ACP_DB_CONNECTION_NAME = 'acpCommerce';

export const acpEntities: EntityClassOrSchema[] = [
  AcpAgentProfileEntity,
  AcpProviderProfileEntity,
  AcpAgentTokenBindingEntity,
  AcpOfferingEntity,
  AcpJobEntity,
  AcpJobEventEntity,
  AcpFeePolicyEntity,
  AcpEvaluationEntity,
  AcpSettlementEntity,
  AcpHandlerVersionEntity,
  AcpAgentExecutionDelegationEntity,
  AcpAgentRegistryReceiptEntity,
  AcpBuybackBurnEntity,
  AcpChainReceiptEntity,
  AcpReputationEventEntity,
  AcpReputationSnapshotEntity,
];

export function isAcpSeparateDbEnabled() {
  return Boolean(process.env.ACP_DATABASE_URL || process.env.ACP_DB_NAME);
}

export const ACP_REPOSITORY_CONNECTION = isAcpSeparateDbEnabled()
  ? ACP_DB_CONNECTION_NAME
  : undefined;

export function createAcpDbOptions(): TypeOrmModuleOptions {
  const options: TypeOrmModuleOptions = {
    name: ACP_DB_CONNECTION_NAME,
    type: 'mysql',
    url: process.env.ACP_DATABASE_URL,
    host: process.env.ACP_DB_HOST || process.env.DB_HOST,
    port: Number(process.env.ACP_DB_PORT || process.env.DB_PORT || 3306),
    username: process.env.ACP_DB_USER || process.env.DB_USER,
    password: process.env.ACP_DB_PASSWORD || process.env.DB_PASSWORD,
    database: process.env.ACP_DB_NAME,
    entities: acpEntities,
    keepConnectionAlive: true,
    logging: ['schema', 'error'],
    synchronize: false,
    extra: {
      connectionLimit: 10,
      waitForConnections: true,
      queueLimit: 25,
      connectTimeout: 5000,
      enableKeepAlive: true,
      keepAliveInitialDelay: 30000,
    },
  };

  if (!process.env.ACP_DATABASE_URL) {
    delete (options as { url?: string }).url;
  }

  return options;
}

export function InjectAcpRepository(entity: EntityClassOrSchema) {
  return InjectRepository(entity, ACP_REPOSITORY_CONNECTION);
}
