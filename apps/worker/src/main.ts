import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

/** O worker não expõe HTTP: é só um contexto de aplicação consumindo filas. */
async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  app.enableShutdownHooks();
  new Logger('Worker').log('worker iniciado, aguardando jobs');
}
await bootstrap();
