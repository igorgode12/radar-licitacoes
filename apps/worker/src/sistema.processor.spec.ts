import type { Job } from 'bullmq';
import type { HeartbeatJob } from './queues.js';
import { SistemaProcessor } from './sistema.processor.js';

describe('SistemaProcessor', () => {
  it('calcula a latência do batimento', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T12:00:01.500Z'));

    const job = { data: { enviadoEm: '2026-12-11T12:00:00.000Z' } } as Job<HeartbeatJob>;
    await expect(new SistemaProcessor().process(job)).resolves.toEqual({ latenciaMs: 1500 });

    vi.useRealTimers();
  });
});
