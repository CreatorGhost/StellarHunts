import {
  ArgumentsHost,
  BadRequestException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import {
  TRACE_ID_HEADER,
  TRACE_ID_PROPERTY,
} from '../interceptors/request-trace.interceptor';
import { GlobalExceptionFilter } from './global-exception.filter';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface MockRequest {
  method: string;
  url: string;
  headers: Record<string, string | string[]>;
  [key: string]: unknown;
}

interface MockResponse {
  headersSent: boolean;
  headers: Record<string, string>;
  getHeader: jest.Mock<string | undefined, [string]>;
  setHeader: jest.Mock<void, [string, string]>;
  status: jest.Mock<MockResponse, [number]>;
  json: jest.Mock<void, [Record<string, unknown>]>;
}

function makeMockHost(
  reqOverrides: Partial<MockRequest> = {},
  resOverrides: Partial<MockResponse> = {},
) {
  const req: MockRequest = {
    method: 'GET',
    url: '/api/v1/puzzles/active',
    headers: {},
    ...reqOverrides,
  };

  const res: MockResponse = {
    headersSent: false,
    headers: {},
    getHeader: jest.fn((name: string) => res.headers[name]),
    setHeader: jest.fn((name: string, value: string) => {
      res.headers[name] = value;
    }),
    status: jest.fn().mockImplementation(() => res),
    json: jest.fn(),
    ...resOverrides,
  };

  const host = {
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => res,
    }),
  } as unknown as ArgumentsHost;

  return { host, req, res };
}

describe('GlobalExceptionFilter', () => {
  let filter: GlobalExceptionFilter;
  let errorSpy: jest.SpyInstance;
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    filter = new GlobalExceptionFilter();
    errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    jest.restoreAllMocks();
  });

  it('includes req.traceId in HttpException JSON response body', () => {
    const traceId = '11111111-2222-4333-8444-555555555555';
    const { host, res } = makeMockHost({
      [TRACE_ID_PROPERTY]: traceId,
      headers: { [TRACE_ID_HEADER.toLowerCase()]: traceId },
    });
    res.headers[TRACE_ID_HEADER] = traceId;

    const exception = new BadRequestException('Invalid puzzle payload');
    filter.catch(exception, host);

    expect(res.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(res.json).toHaveBeenCalledWith({
      statusCode: HttpStatus.BAD_REQUEST,
      timestamp: expect.any(String),
      path: '/api/v1/puzzles/active',
      message: exception.getResponse(),
      traceId,
    });
    expect(res.setHeader).not.toHaveBeenCalled();
  });

  it('falls back to x-trace-id request header when req.traceId is absent', () => {
    const upstreamTraceId = 'upstream-trace-abc-123';
    const { host, res } = makeMockHost({
      headers: { [TRACE_ID_HEADER.toLowerCase()]: upstreamTraceId },
    });

    filter.catch(new BadRequestException('Missing field'), host);

    expect(res.setHeader).toHaveBeenCalledWith(
      TRACE_ID_HEADER,
      upstreamTraceId,
    );
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: HttpStatus.BAD_REQUEST,
        traceId: upstreamTraceId,
      }),
    );
  });

  it('falls back to existing X-Trace-Id response header when request has no traceId', () => {
    const responseTraceId = '22222222-3333-4444-8555-666666666666';
    const { host, res } = makeMockHost();
    res.headers[TRACE_ID_HEADER] = responseTraceId;

    filter.catch(new BadRequestException('Bad input'), host);

    expect(res.setHeader).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        traceId: responseTraceId,
      }),
    );
  });

  it('generates a UUID v4 traceId and sets X-Trace-Id header when none is present', () => {
    const { host, res } = makeMockHost();

    filter.catch(new BadRequestException('Guard rejected'), host);

    const payload = res.json.mock.calls[0][0] as { traceId: string };
    expect(payload.traceId).toMatch(UUID_RE);
    expect(res.setHeader).toHaveBeenCalledWith(
      TRACE_ID_HEADER,
      payload.traceId,
    );
  });

  it('includes traceId for unhandled Error in non-production and masks in production', () => {
    const traceId = '33333333-4444-4555-8666-777777777777';
    process.env.NODE_ENV = 'test';
    const devCase = makeMockHost({ [TRACE_ID_PROPERTY]: traceId });

    filter.catch(new Error('Database connection lost'), devCase.host);

    expect(devCase.res.status).toHaveBeenCalledWith(
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
    expect(devCase.res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message: 'Database connection lost',
        traceId,
      }),
    );

    process.env.NODE_ENV = 'production';
    const prodCase = makeMockHost({ [TRACE_ID_PROPERTY]: traceId });

    filter.catch(new Error('Database connection lost'), prodCase.host);

    expect(prodCase.res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message: 'Internal server error',
        traceId,
      }),
    );
  });

  it('includes traceId in error logs for correlation', () => {
    const traceId = '44444444-5555-4666-8777-888888888888';
    const { host } = makeMockHost({ [TRACE_ID_PROPERTY]: traceId });

    filter.catch(new Error('Boom'), host);

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining(`[${traceId}]`),
      expect.any(String),
    );
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining(`[${traceId}] HTTP 500 Error`),
    );
  });
});
