import { NestFactory } from '@nestjs/core';
import { loadEnv } from '@radar/shared';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const env = loadEnv();
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  app.enableCors({ origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000' });
  await app.listen(env.API_PORT);
}
await bootstrap();
