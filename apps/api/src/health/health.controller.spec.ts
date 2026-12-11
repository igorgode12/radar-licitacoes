import { Test } from '@nestjs/testing';
import type { Response } from 'express';
import { InfraService } from '../infra/infra.module.js';
import { HealthController } from './health.controller.js';

function setup(database: boolean, redis: boolean) {
  const infra = {
    pingDatabase: vi.fn().mockResolvedValue(database),
    pingRedis: vi.fn().mockResolvedValue(redis),
  };
  const res = { status: vi.fn() } as unknown as Response;
  return { infra, res };
}

async function controllerWith(infra: Partial<InfraService>) {
  const moduleRef = await Test.createTestingModule({
    controllers: [HealthController],
    providers: [{ provide: InfraService, useValue: infra }],
  }).compile();
  return moduleRef.get(HealthController);
}

describe('HealthController', () => {
  it('retorna ok quando banco e Redis respondem', async () => {
    const { infra, res } = setup(true, true);
    const controller = await controllerWith(infra);

    await expect(controller.check(res)).resolves.toEqual({
      status: 'ok',
      checks: { database: true, redis: true },
    });
    expect(res.status).not.toHaveBeenCalled();
  });

  it('retorna 503 e degraded quando o banco está fora', async () => {
    const { infra, res } = setup(false, true);
    const controller = await controllerWith(infra);

    const report = await controller.check(res);

    expect(report.status).toBe('degraded');
    expect(report.checks.database).toBe(false);
    expect(res.status).toHaveBeenCalledWith(503);
  });
});
