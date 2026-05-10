import { forwardRef, Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DbcPoolEntity } from '@src/common/db/entities/dbc.pool.entity';
import { XConnectionEntity } from '@src/common/db/entities/x.connect.entity';
import { WalletModule } from '@src/modules/wallet/wallet.module';
import { AcpController } from './acp.controller';
import { AcpAgentHttpClient } from './acp.agent.http.client';
import { AcpBuybackBurnWorker } from './acp.buyback-burn.worker';
import {
  ACP_REPOSITORY_CONNECTION,
  acpEntities,
  createAcpDbOptions,
  isAcpSeparateDbEnabled,
} from './acp.db';
import { AcpJobReconciliationWorker } from './acp.job-reconciliation.worker';
import { AcpService } from './acp.service';

const acpRepositoryFeature = ACP_REPOSITORY_CONNECTION
  ? TypeOrmModule.forFeature(acpEntities, ACP_REPOSITORY_CONNECTION)
  : TypeOrmModule.forFeature(acpEntities);

@Module({
  imports: [
    HttpModule,
    forwardRef(() => WalletModule),
    TypeOrmModule.forFeature([DbcPoolEntity, XConnectionEntity]),
    ...(isAcpSeparateDbEnabled()
      ? [TypeOrmModule.forRoot(createAcpDbOptions())]
      : []),
    acpRepositoryFeature,
  ],
  controllers: [AcpController],
  providers: [
    AcpService,
    AcpAgentHttpClient,
    AcpBuybackBurnWorker,
    AcpJobReconciliationWorker,
  ],
  exports: [AcpService],
})
export class AcpModule {}
