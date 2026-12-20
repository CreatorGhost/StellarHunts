export interface CorsOptions {
  origin: string | string[];
  credentials: boolean;
  methods: string[];
  allowedHeaders: string[];
}

export interface CorsConfigInput {
  origin?: string | string[] | null;
  methods?: string[] | null;
  allowedHeaders?: string[] | null;
  credentials?: boolean | null;
  environment?: string | null;
}

export const DEFAULT_CORS_METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'];
export const DEFAULT_CORS_ALLOWED_HEADERS = [
  'Origin',
  'X-Requested-With',
  'Content-Type',
  'Accept',
  'Authorization',
];
export const LOCAL_FRONTEND_ORIGIN = 'http://localhost:3000';

function normalizeOrigins(
  origin: string | string[] | null | undefined,
): string[] {
  if (Array.isArray(origin)) {
    return origin.map((entry) => entry.trim()).filter(Boolean);
  }
  if (typeof origin === 'string') {
    return origin
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Builds the CORS options used by the HTTP bootstrap and rejects unsafe
 * combinations at startup:
 *
 * - Credentials cannot be enabled when the origin is `*`.
 * - Outside development/test an explicit origin is required, and `*` is never
 *   accepted.
 *
 * Throwing here stops the process before it starts accepting traffic instead
 * of silently serving an unsafe CORS policy.
 */
export function resolveCorsOptions(input: CorsConfigInput = {}): CorsOptions {
  const origins = normalizeOrigins(input.origin);
  const credentials = input.credentials ?? true;
  const environment =
    input.environment ?? process.env.NODE_ENV ?? 'development';
  const isLocalEnvironment =
    environment === 'development' || environment === 'test';
  const hasWildcard = origins.includes('*');

  if (hasWildcard && credentials) {
    throw new Error(
      "Invalid CORS configuration: credentials cannot be enabled when the origin is '*'.",
    );
  }

  if (!isLocalEnvironment) {
    if (origins.length === 0) {
      throw new Error(
        `Invalid CORS configuration: set FRONTEND_URL to an explicit allowed origin when NODE_ENV=${environment}.`,
      );
    }
    if (hasWildcard) {
      throw new Error(
        `Invalid CORS configuration: wildcard origin '*' is not allowed when NODE_ENV=${environment}.`,
      );
    }
  }

  if (origins.length === 0) {
    origins.push(LOCAL_FRONTEND_ORIGIN);
  }

  return {
    origin: origins.length === 1 ? origins[0] : origins,
    credentials,
    methods: input.methods?.length ? input.methods : DEFAULT_CORS_METHODS,
    allowedHeaders: input.allowedHeaders?.length
      ? input.allowedHeaders
      : DEFAULT_CORS_ALLOWED_HEADERS,
  };
}

/**
 * Legacy production helper retained for callers outside the bootstrap. New
 * code should use {@link resolveCorsOptions}.
 */
export function getProductionCorsConfig(
  allowedOrigins: string[] = [],
): CorsOptions {
  const isProduction = process.env.NODE_ENV === 'production';
  const defaultOrigins = isProduction
    ? allowedOrigins
    : [LOCAL_FRONTEND_ORIGIN];

  return {
    origin: defaultOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
    allowedHeaders: DEFAULT_CORS_ALLOWED_HEADERS,
  };
}
