import type { NestExpressApplication } from '@nestjs/platform-express';

/**
 * Maximum accepted request body size for JSON payloads. Nest's default
 * (100kb) is too small for some puzzle/content payloads, while unbounded
 * bodies increase the denial-of-service surface. Keep both limits aligned
 * with the documentation in `backend/README.md`.
 */
export const JSON_BODY_LIMIT = '1mb';

/** Maximum accepted request body size for urlencoded payloads. */
export const URLENCODED_BODY_LIMIT = '1mb';

export function configureBodyLimits(
  app: Pick<NestExpressApplication, 'useBodyParser'>,
): void {
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT });
  app.useBodyParser('urlencoded', {
    limit: URLENCODED_BODY_LIMIT,
    extended: true,
  });
}
