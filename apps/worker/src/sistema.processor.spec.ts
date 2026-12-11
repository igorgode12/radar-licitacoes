import type { Job } from 'bullmq';
import type { HeartbeatJob } from './queues.js';
import { SistemaProcessor } from './sistema.processor.js';

describe('SistemaProcessor', () => {
  afterEach(() => vi.useRealTimers());

  it('mede a latência a partir do horário agendado (criação + atraso)', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T12:01:01.500Z'));

    const job = {
      timestamp: new Date('2026-12-11T12:00:00.000Z').getTime(),
      opts: { delay: 60_000 },
      data: { enviadoEm: '2026-12-11T12:00:00.000Z' },
    } as unknown as Job<HeartbeatJob>;

    await expect(new SistemaProcessor().process(job)).resolves.toEqual({ latenciaMs: 1500 });
  });
});
