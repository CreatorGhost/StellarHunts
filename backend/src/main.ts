import { Logger, ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';

import { AppModule } from './app.module';
import { DOCS_ROUTE_EXCLUSIONS, buildApiPrefix } from './api-prefix';
import { resolveCorsOptions } from './common/config/cors-config';
import { configureBodyLimits } from './request-limits';
import { setupSwagger } from './swagger';
import { securityHeadersConfig } from './security-headers';
import { configureTrustProxy } from './trust-proxy';
import { RequestTraceInterceptor } from './common/interceptors/request-trace.interceptor';

export async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const configService = app.get<ConfigService>(ConfigService);

  // Issue #1120: make Express trust proxy configurable so request.ip honours
  // X-Forwarded-For only when a known reverse proxy fronts the API.
  configureTrustProxy(
    app,
    configService.get<string>('appConfig.trustProxy') ??
      process.env.TRUST_PROXY,
  );

  app.setGlobalPrefix(
    buildApiPrefix(configService.get<string>('appConfig.apiVersion')),
    { exclude: DOCS_ROUTE_EXCLUSIONS },
  );

  // Issue #1117: reject wildcard origins with credentials, and require an
  // explicit allowed origin outside development/test.
  app.enableCors(
    resolveCorsOptions({
      origin: configService.get<string>('appConfig.cors.origin'),
      methods: configService.get<string[]>('appConfig.cors.methods'),
      allowedHeaders: configService.get<string[]>(
        'appConfig.cors.allowedHeaders',
      ),
      credentials: configService.get<boolean>('appConfig.cors.credentials'),
      environment: configService.get<string>('appConfig.environment'),
    }),
  );
  app.use(helmet(securityHeadersConfig));
  // Issue #1119: bound JSON/urlencoded request bodies so oversized payloads
  // are rejected with HTTP 413 instead of consuming unbounded memory.
  configureBodyLimits(app);
  // forbidNonWhitelisted is the settled posture (issue #529): unknown
  // properties must be rejected with 400, not silently stripped. The pipe
  // spec in src/config/global-validation-pipe.spec.ts asserts this mode.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // Issue #753: Apply structured request tracing globally.
  // Every request receives a UUID trace ID (X-Trace-Id header) and emits
  // JSON-structured incoming_request / outgoing_response log events.
  // Sampling is controlled via LOG_SAMPLE_RATE env var (0–1, default 1).
  app.useGlobalInterceptors(new RequestTraceInterceptor());

  // Respect `appConfig.swagger.enabled` (see backend/config/app.config.ts):
  // the UI is mounted in development but stays off by default in
  // production/staging/test unless `SWAGGER_ENABLED=true` is set explicitly.
  setupSwagger(app, configService);

  app.enableShutdownHooks();

  const port = Number.parseInt(process.env.PORT ?? '3001', 10);
  await app.listen(port);
  logger.log(`StellarHunts API listening on http://localhost:${port}`);
}

if (require.main === module) {
  void bootstrap();
}
