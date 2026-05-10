import { HttpService } from '@nestjs/axios';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';

type RunAcpHandlerOptions = {
  jobId: string;
  runId: string;
  offeringId: string;
  handlerVersionId: string;
  artifactUri: string;
  artifactHash: string;
  input: Record<string, any>;
  context: Record<string, any>;
  runtimeSeconds?: number;
  executionGrant: {
    token: string;
    expiresAt: string;
    priceSnapshotHash: string;
  };
};

@Injectable()
export class AcpAgentHttpClient {
  private readonly logger = new Logger(AcpAgentHttpClient.name);
  private readonly baseUrl =
    process.env.IDOLLY_AGENT_URL ||
    process.env.IDOL_CHAT_API_URL ||
    'http://127.0.0.1:8000';

  constructor(private readonly httpService: HttpService) {}

  async runHandler(options: RunAcpHandlerOptions) {
    const apiKey = process.env.IDOLLY_AGENT_API_KEY || process.env.IDOL_CHAT_API_KEY;
    if (!apiKey) {
      throw new BadRequestException(
        'IDOLLY_AGENT_API_KEY or IDOL_CHAT_API_KEY is required to run ACP jobs',
      );
    }

    try {
      const response = await this.httpService.axiosRef.post(
        `${this.baseUrl.replace(/\/+$/, '')}/v1/acp/runs`,
        {
          jobId: options.jobId,
          runId: options.runId,
          offeringId: options.offeringId,
          handlerVersionId: options.handlerVersionId,
          artifactUri: options.artifactUri,
          artifactHash: options.artifactHash,
          input: options.input,
          context: options.context,
          runtimeSeconds: options.runtimeSeconds,
          executionGrant: options.executionGrant,
        },
        {
          headers: {
            Authorization: `ApiKey ${apiKey}`,
          },
        },
      );

      return response.data?.data ?? response.data;
    } catch (error: any) {
      this.logger.error(
        `ACP agent run failed: ${error?.message}`,
        error?.stack,
      );
      throw new BadRequestException('ACP agent run failed');
    }
  }
}
