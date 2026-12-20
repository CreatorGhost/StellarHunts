import axios from "axios";

// Single source of truth for the backend API base URL and versioned prefix.
//
// The backend serves every route under `/api/<API_VERSION>` (see
// `backend/src/main.ts` and `backend/config/app.config.ts`), so the
// frontend must build all backend URLs through `apiUrl()` to stay in
// sync. The prefix is versioned on the backend via `API_VERSION` and
// defaulted to `v1` here — change both together.
//
// Override the backend origin with `NEXT_PUBLIC_API_URL` when the API is
// not served from `http://localhost:3001` (the dev default). The value is
// the origin only (no `/api/v1` suffix); see `frontend/README.md` for the
// environment variable reference.

const API_VERSION = "v1";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"
).replace(/\/+$/, "");

const DEFAULT_TIMEOUT = 10_000;
const DEFAULT_RETRIES = 2;

/**
 * Typed error thrown by every `apiClient` call.
 *
 * Properties:
 *  - `status`: HTTP status code (undefined for network/timeout errors)
 *  - `code`: backend error code or HTTP status, fallback `"API_ERROR"`
 *  - `data`: parsed response body returned by the backend
 *  - `cause`: the original axios/network error
 */
export class ApiError extends Error {
  constructor(message, { status, data, code, cause } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code ?? status ?? "API_ERROR";
    this.data = data;
    this.cause = cause;
    this.isApiError = true;
  }
}

/**
 * Builds a backend API URL for a route path, e.g.
 * `apiUrl("/auth/login")` → `http://localhost:3001/api/v1/auth/login`.
 *
 * @param {string} path - route path, with or without a leading "/"
 */
export function apiUrl(path) {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${API_BASE_URL}/api/${API_VERSION}${normalized}`;
}

/**
 * Converts any axios/network/backend error into an {@link ApiError}.
 *
 * The backend validation pipe returns `message` as an array for multi-field
 * errors, so arrays are joined into one readable string.
 */
export function normalizeApiError(error) {
  if (error instanceof ApiError) return error;

  const responseData = error?.response?.data;
  const rawMessage =
    responseData?.message ?? responseData?.error ?? error?.message ?? "Request failed";
  const message = Array.isArray(rawMessage) ? rawMessage.join(", ") : String(rawMessage);

  return new ApiError(message, {
    status: error?.response?.status,
    data: responseData,
    code: responseData?.code ?? responseData?.errorCode ?? error?.code,
    cause: error,
  });
}

function isRetryable(error) {
  const status = error?.response?.status ?? error?.status;
  return !status || status === 408 || status === 425 || status === 429 || status >= 500;
}

/**
 * Creates the axios instance used for every backend request.
 *
 * Interceptors live here so auth defaults and error normalisation cannot
 * drift between services/stores:
 *  - request: sends credentials by default and accepts JSON responses.
 *  - response: rejects with a typed {@link ApiError}.
 *
 * Tests may mock `axios` without `create`; in that case the default export is
 * used directly so the request contract stays identical.
 */
function createHttpClient() {
  const instance =
    typeof axios.create === "function"
      ? axios.create({ timeout: DEFAULT_TIMEOUT, withCredentials: true })
      : null;
  const client = instance || axios;

  if (client?.interceptors?.request?.use) {
    client.interceptors.request.use((config) => {
      const headers = { ...(config.headers || {}) };
      if (!headers.Accept) headers.Accept = "application/json";
      return {
        ...config,
        headers,
        withCredentials: config.withCredentials ?? true,
      };
    });
  }

  if (client?.interceptors?.response?.use) {
    client.interceptors.response.use(
      (response) => response,
      (error) => Promise.reject(normalizeApiError(error)),
    );
  }

  return client;
}

const httpClient = createHttpClient();

async function request(method, path, data, options = {}) {
  const {
    retries = DEFAULT_RETRIES,
    timeout = DEFAULT_TIMEOUT,
    withCredentials = true,
    ...config
  } = options;
  const requestConfig = { ...config, timeout, withCredentials };
  const url = apiUrl(path);

  for (let attempt = 0; ; attempt += 1) {
    try {
      if (method === "get" || method === "delete") {
        return await httpClient[method](url, requestConfig);
      }
      return await httpClient[method](url, data, requestConfig);
    } catch (error) {
      const apiError = normalizeApiError(error);
      if (attempt >= retries || !isRetryable(apiError)) {
        throw apiError;
      }
    }
  }
}

export const apiClient = {
  get: (path, options) => request("get", path, undefined, options),
  delete: (path, options) => request("delete", path, undefined, options),
  post: (path, data, options) => request("post", path, data, options),
  put: (path, data, options) => request("put", path, data, options),
  patch: (path, data, options) => request("patch", path, data, options),
};

export { API_BASE_URL, API_VERSION, DEFAULT_TIMEOUT, DEFAULT_RETRIES };
