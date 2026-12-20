import { registerAs } from '@nestjs/config';

import { resolveApiVersion } from '../src/api-prefix';

// Registers a namespaced "appConfig" configuration factory with NestJS's
// ConfigModule. Once registered, this config can be injected elsewhere via
// ConfigService.get('appConfig') or @Inject(appConfig.KEY).
export default registerAs('appConfig', () => {
    // Falls back to 'development' when NODE_ENV isn't set (e.g. local runs
    // without a .env file), so downstream checks always have a defined value.
    const environment = process.env.NODE_ENV || 'development';

    const isLocalEnvironment =
        environment === 'development' || environment === 'test';

    // `/docs` is default-on in development only. Every other environment
    // (production, staging, test) must opt back in explicitly via
    // `SWAGGER_ENABLED=true`.
    const swaggerDisabledByDefault =
        environment === 'production' ||
        environment === 'staging' ||
        environment === 'test';

    return {
        environment,

        // Version segment of the global route prefix (env `API_VERSION`).
        // Resolved through the same helper as `src/api-prefix.ts`, so an unset
        // or blank value yields `v1` here too instead of `undefined`.
        apiVersion: resolveApiVersion(process.env.API_VERSION),

        // Express `trust proxy` setting (see src/trust-proxy.ts). Off by
        // default: enable it only when a reverse proxy fronts the API.
        trustProxy: process.env.TRUST_PROXY ?? 'false',

        // CORS configuration applied to incoming requests.
        cors: {
            // Which origin(s) are allowed to call this API. Local development
            // and tests may fall back to the local frontend; every other
            // environment must set FRONTEND_URL explicitly (validated at
            // startup in src/main.ts).
            origin:
                process.env.FRONTEND_URL ||
                (isLocalEnvironment ? 'http://localhost:3000' : ''),
            // HTTP methods permitted for cross-origin requests.
            methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
            // Request headers the browser is allowed to send.
            allowedHeaders: [
                'Origin',
                'X-Requested-With',
                'Content-Type',
                'Accept',
                'Authorization',
            ],
            // Allows cookies/auth headers to be included in cross-origin requests.
            credentials: true,
        },

        // Swagger /docs is a powerful introspection surface (it can reveal
        // controller paths, DTO shapes, and schema internals), so it is
        // disabled by default outside development/test. To opt back in on a
        // non-local environment, set SWAGGER_ENABLED=true explicitly.
        swagger: {
            // In production/staging/test, Swagger stays off unless explicitly
            // turned on via env var (compared case-insensitively, matching the
            // Joi boolean in `src/config/config.validation.ts`). In any other
            // environment (e.g. local development) it is on by default.
            enabled: swaggerDisabledByDefault
                ? process.env.SWAGGER_ENABLED?.trim().toLowerCase() === 'true'
                : true,
        },
    };
});
