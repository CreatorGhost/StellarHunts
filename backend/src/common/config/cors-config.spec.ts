import {
  DEFAULT_CORS_ALLOWED_HEADERS,
  DEFAULT_CORS_METHODS,
  LOCAL_FRONTEND_ORIGIN,
  resolveCorsOptions,
} from './cors-config';

describe('resolveCorsOptions', () => {
  it('returns configured origins, methods, headers and credentials', () => {
    expect(
      resolveCorsOptions({
        origin: 'https://app.example',
        methods: ['GET', 'POST'],
        allowedHeaders: ['Authorization'],
        credentials: true,
        environment: 'production',
      }),
    ).toEqual({
      origin: 'https://app.example',
      methods: ['GET', 'POST'],
      allowedHeaders: ['Authorization'],
      credentials: true,
    });
  });

  it('uses the local frontend origin and defaults in development', () => {
    expect(
      resolveCorsOptions({
        origin: '',
        environment: 'development',
      }),
    ).toEqual({
      origin: LOCAL_FRONTEND_ORIGIN,
      methods: DEFAULT_CORS_METHODS,
      allowedHeaders: DEFAULT_CORS_ALLOWED_HEADERS,
      credentials: true,
    });
  });

  it('rejects credentials enabled with a wildcard origin', () => {
    expect(() =>
      resolveCorsOptions({
        origin: '*',
        credentials: true,
        environment: 'test',
      }),
    ).toThrow(/credentials cannot be enabled/);
  });

  it('allows a wildcard origin without credentials in development/test', () => {
    expect(
      resolveCorsOptions({
        origin: '*',
        credentials: false,
        environment: 'test',
      }).origin,
    ).toBe('*');
  });

  it('requires an explicit origin outside development and test', () => {
    expect(() =>
      resolveCorsOptions({
        origin: '',
        environment: 'production',
      }),
    ).toThrow(/FRONTEND_URL/);
  });

  it('rejects a wildcard origin outside development and test', () => {
    expect(() =>
      resolveCorsOptions({
        origin: '*',
        credentials: false,
        environment: 'production',
      }),
    ).toThrow(/wildcard origin/);
  });

  it('supports a comma-separated origin allowlist', () => {
    expect(
      resolveCorsOptions({
        origin: 'https://a.example, https://b.example',
        credentials: false,
        environment: 'production',
      }).origin,
    ).toEqual(['https://a.example', 'https://b.example']);
  });
});
