import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => {
  const requestHandlers = [];
  const responseHandlers = [];
  const instance = {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    interceptors: {
      request: {
        use: vi.fn((handler) => {
          requestHandlers.push(handler);
          return 0;
        }),
      },
      response: {
        use: vi.fn((onFulfilled, onRejected) => {
          responseHandlers.push({ onFulfilled, onRejected });
          return 0;
        }),
      },
    },
  };
  return {
    instance,
    requestHandlers,
    responseHandlers,
    create: vi.fn(() => instance),
  };
});

vi.mock('axios', () => ({
  default: { create: mocks.create },
}));

import { apiClient, apiUrl, ApiError, normalizeApiError } from '@/lib/api';

describe('frontend API client (lib/api.js)', () => {
  beforeEach(() => {
    mocks.instance.get.mockReset();
    mocks.instance.post.mockReset();
  });

  it('builds backend URLs under /api/v1 from the configured origin', () => {
    expect(apiUrl('/rewards')).toBe('http://localhost:3001/api/v1/rewards');
    expect(apiUrl('auth/login')).toBe('http://localhost:3001/api/v1/auth/login');
  });

  it('registers request/response interceptors on the dedicated axios instance', () => {
    expect(mocks.requestHandlers).toHaveLength(1);
    expect(mocks.responseHandlers).toHaveLength(1);
    expect(typeof mocks.requestHandlers[0]).toBe('function');
    expect(typeof mocks.responseHandlers[0].onRejected).toBe('function');
  });

  it('request interceptor applies JSON Accept and credentials defaults', () => {
    const handler = mocks.requestHandlers[0];
    const config = handler({ headers: {} });
    expect(config.headers.Accept).toBe('application/json');
    expect(config.withCredentials).toBe(true);

    const custom = handler({ headers: {}, withCredentials: false });
    expect(custom.withCredentials).toBe(false);
  });

  it('normalizes backend errors into typed ApiError instances', async () => {
    const onRejected = mocks.responseHandlers[0].onRejected;
    const error = await onRejected({
      response: {
        status: 400,
        data: { message: ['title must be a string', 'content is required'], code: 'VALIDATION' },
      },
    }).catch((err) => err);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toBe('title must be a string, content is required');
    expect(error.status).toBe(400);
    expect(error.code).toBe('VALIDATION');
    expect(error.data).toEqual({
      message: ['title must be a string', 'content is required'],
      code: 'VALIDATION',
    });
    expect(normalizeApiError(error)).toBe(error);
  });

  it('retries retryable failures and returns the successful response', async () => {
    mocks.instance.get
      .mockRejectedValueOnce({ response: { status: 503, data: { message: 'unavailable' } } })
      .mockResolvedValueOnce({ data: { ok: true } });

    const response = await apiClient.get('/retries', { retries: 1 });
    expect(response.data).toEqual({ ok: true });
    expect(mocks.instance.get).toHaveBeenCalledTimes(2);
  });

  it('does not retry a non-retryable 404 and throws ApiError', async () => {
    mocks.instance.get.mockRejectedValue({
      response: { status: 404, data: { message: 'Not found' } },
    });

    await expect(apiClient.get('/missing', { retries: 2 })).rejects.toMatchObject({
      name: 'ApiError',
      status: 404,
      message: 'Not found',
    });
    expect(mocks.instance.get).toHaveBeenCalledTimes(1);
  });
});
