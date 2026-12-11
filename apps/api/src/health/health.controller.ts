import { Controller, Get, HttpCode, HttpStatus, Res } from '@nestjs/common';
import type { Response } from 'express';
import { InfraService } from '../infra/infra.module.js';

export interface HealthReport {
  status: 'ok' | 'degraded';
  checks: { database: boolean; redis: boolean };
}

@Controller('health')
export class HealthController {
  constructor(private readonly infra: InfraService) {}

  /** 200 quando tudo responde; 503 quando alguma dependência está fora. */
  @Get()
  @HttpCode(HttpStatus.OK)
  async check(@Res({ passthrough: true }) res: Response): Promise<HealthReport> {
    const [database, redis] = await Promise.all([
      this.infra.pingDatabase(),
      this.infra.pingRedis(),
    ]);
    const ok = database && redis;
    if (!ok) res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return { status: ok ? 'ok' : 'degraded', checks: { database, redis } };
  }
}
