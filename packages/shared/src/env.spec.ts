import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';

const valid = {
  DATABASE_URL: 'postgresql://radar:radar@localhost:5432/radar',
  REDIS_URL: 'redis://localhost:6379',
};

describe('loadEnv', () => {
  it('aplica valores padrão', () => {
    const env = loadEnv(valid);
    expect(env.NODE_ENV).toBe('development');
    expect(env.API_PORT).toBe(3001);
  });

  it('converte a porta de texto para número', () => {
    expect(loadEnv({ ...valid, API_PORT: '4000' }).API_PORT).toBe(4000);
  });

  it('lista todas as variáveis com problema', () => {
    expect(() => loadEnv({ DATABASE_URL: 'mysql://x', REDIS_URL: undefined })).toThrow(
      /DATABASE_URL[\s\S]*REDIS_URL/,
    );
  });
});
