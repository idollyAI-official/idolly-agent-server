import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AcpService } from './acp.service';

@Injectable()
export class AcpJobReconciliationWorker {
  private readonly logger = new Logger(AcpJobReconciliationWorker.name);

  constructor(private readonly acpService: AcpService) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async reconcileExpiredJobs() {
    if (process.env.ACP_JOB_RECONCILER_ENABLED !== 'true') return;
    try {
      const result = await this.acpService.reconcileExpiredJobs();
      if (result.expired > 0) {
        this.logger.warn(`[ACP] Marked ${result.expired} expired jobs`);
      }
    } catch (error: any) {
      this.logger.error(`ACP job reconciliation failed: ${error.message}`);
    }
  }
}
