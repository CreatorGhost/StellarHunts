import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';

import { DOCS_ROUTE_EXCLUSIONS } from './api-prefix';
import { JSON_BODY_LIMIT, URLENCODED_BODY_LIMIT } from './request-limits';
import { securityHeadersConfig } from './security-headers';
import { bootstrap } from './main';

jest.mock('./app.module', () => ({ AppModule: class AppModule {} }));
jest.mock('./common/interceptors/request-trace.interceptor', () => ({
  RequestTraceInterceptor: class RequestTraceInterceptor {},
}));
jest.mock('@nestjs/config', () => ({
  ConfigService: class ConfigService {},
}));
jest.mock('helmet', () => jest.fn(() => 'helmet-middleware'));
jest.mock('@nestjs/swagger', () => {
  class DocumentBuilder {
    setTitle() {
      return this;
    }
    setDescription() {
      return this;
    }
    setVersion() {
      return this;
    }
    addBearerAuth() {
      return this;
    }
    build() {
      return {};
    }
  }

  return {
    DocumentBuilder,
    SwaggerModule: {
      createDocument: jest.fn(() => ({})),
      setup: jest.fn(),
    },
  };
});

describe('bootstrap', () => {
  const defaultConfigValues: Record<string, unknown> = {
    'appConfig.apiVersion': 'v2',
    'appConfig.environment': 'development',
    'appConfig.trustProxy': 'loopback',
    'appConfig.cors.origin': 'https://frontend.example',
    'appConfig.cors.methods': ['GET', 'POST'],
    'appConfig.cors.allowedHeaders': ['Authorization'],
    'appConfig.cors.credentials': false,
    'appConfig.swagger.enabled': false,
  };
  let configValues: Record<string, unknown>;

  const app = {
    get: jest.fn(),
    set: jest.fn(),
    useBodyParser: jest.fn(),
    setGlobalPrefix: jest.fn(),
    enableCors: jest.fn(),
    use: jest.fn(),
    useGlobalPipes: jest.fn(),
    useGlobalInterceptors: jest.fn(),
    enableShutdownHooks: jest.fn(),
    listen: jest.fn(),
  };
  const configService = {
    get: jest.fn((key: string) => configValues[key]),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    configValues = { ...defaultConfigValues };
    configService.get.mockImplementation((key: string) => configValues[key]);
    app.get.mockReturnValue(configService);
    jest.spyOn(NestFactory, 'create').mockResolvedValue(app as never);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('uses the configured API version and leaves docs and health routes unprefixed', async () => {
    await bootstrap();

    expect(app.setGlobalPrefix).toHaveBeenCalledWith('api/v2', {
      exclude: DOCS_ROUTE_EXCLUSIONS,
    });
  });

  it('falls back to the tested prefix builder default when API_VERSION is unset', async () => {
    delete configValues['appConfig.apiVersion'];

    await bootstrap();

    expect(app.setGlobalPrefix).toHaveBeenCalledWith('api/v1', {
      exclude: DOCS_ROUTE_EXCLUSIONS,
    });
  });

  it('applies configured CORS options and the shared Helmet policy', async () => {
    await bootstrap();

    expect(app.enableCors).toHaveBeenCalledWith({
      origin: 'https://frontend.example',
      methods: ['GET', 'POST'],
      allowedHeaders: ['Authorization'],
      credentials: false,
    });
    expect(helmet).toHaveBeenCalledWith(securityHeadersConfig);
    expect(app.use).toHaveBeenCalledWith('helmet-middleware');
  });

  it('rejects credentials combined with a wildcard CORS origin at startup', async () => {
    configValues['appConfig.cors.origin'] = '*';
    configValues['appConfig.cors.credentials'] = true;

    await expect(bootstrap()).rejects.toThrow(/credentials cannot be enabled/);
    expect(app.enableCors).not.toHaveBeenCalled();
  });

  it('requires an explicit CORS origin outside development and test', async () => {
    configValues['appConfig.environment'] = 'production';
    configValues['appConfig.cors.origin'] = '';

    await expect(bootstrap()).rejects.toThrow(/FRONTEND_URL/);
    expect(app.enableCors).not.toHaveBeenCalled();
  });

  it('rejects a wildcard CORS origin outside development and test', async () => {
    configValues['appConfig.environment'] = 'production';
    configValues['appConfig.cors.origin'] = '*';
    configValues['appConfig.cors.credentials'] = false;

    await expect(bootstrap()).rejects.toThrow(/wildcard origin/);
    expect(app.enableCors).not.toHaveBeenCalled();
  });

  it('applies the configured trust proxy setting', async () => {
    await bootstrap();

    expect(app.set).toHaveBeenCalledWith('trust proxy', 'loopback');
  });

  it('configures bounded JSON and urlencoded request bodies', async () => {
    await bootstrap();

    expect(app.useBodyParser).toHaveBeenCalledWith('json', {
      limit: JSON_BODY_LIMIT,
    });
    expect(app.useBodyParser).toHaveBeenCalledWith('urlencoded', {
      limit: URLENCODED_BODY_LIMIT,
      extended: true,
    });
  });

  it('omits Swagger when disabled and mounts it when enabled', async () => {
    await bootstrap();
    expect(SwaggerModule.setup).not.toHaveBeenCalled();

    configValues['appConfig.swagger.enabled'] = true;
    await bootstrap();

    expect(SwaggerModule.setup).toHaveBeenCalledWith(
      'docs',
      app,
      expect.any(Object),
      expect.objectContaining({
        customSiteTitle: 'StellarHunts API Reference',
      }),
    );
  });

  it('enables Nest shutdown hooks before listening', async () => {
    await bootstrap();

    expect(app.enableShutdownHooks).toHaveBeenCalledTimes(1);
    expect(app.enableShutdownHooks.mock.invocationCallOrder[0]).toBeLessThan(
      app.listen.mock.invocationCallOrder[0],
    );
  });
});
