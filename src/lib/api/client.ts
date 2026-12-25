/**
 * API Client
 * 
 * Centralized API client with:
 * - Error handling and retry logic
 * - Token management
 * - Request/response interceptors
 * - Session header injection
 * - Sonner toast notifications on errors
 */

import { toast } from "sonner";

// ============================================
// Configuration
// ============================================

function normalizeApiBaseUrl(rawUrl?: string): string {
  const fallback = 'http://localhost:8000';
  const configured = (rawUrl || fallback).trim().replace(/\/$/, '');

  // Prevent mixed content: always upgrade non-localhost http URLs to https.
  if (
    configured.startsWith('http://') &&
    !configured.startsWith('http://localhost') &&
    !configured.startsWith('http://127.0.0.1')
  ) {
    return configured.replace(/^http:\/\//, 'https://');
  }

  return configured;
}

const RAW_API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  process.env.NEXT_PUBLIC_BACKEND_URL ||
  'http://localhost:8000';

export const API_BASE_URL = normalizeApiBaseUrl(RAW_API_BASE_URL);

// Request timeout in milliseconds
const REQUEST_TIMEOUT = 30000;

// ============================================
// Error Classes
// ============================================

export class ApiRequestError extends Error {
  status: number;
  detail: string;
  retryAfter?: number;

  constructor(status: number, detail: string, retryAfter?: number) {
    super(detail);
    this.name = 'ApiRequestError';
    this.status = status;
    this.detail = detail;
    this.retryAfter = retryAfter;
  }
}

export class NetworkError extends Error {
  constructor(message: string = 'Network error. Please check your connection.') {
    super(message);
    this.name = 'NetworkError';
  }
}

export class TimeoutError extends Error {
  constructor(message: string = 'Request timed out. Please try again.') {
    super(message);
    this.name = 'TimeoutError';
  }
}

// ============================================
// Token Management
// ============================================

let tokenGetter: (() => Promise<string | null>) | null = null;
let sessionIdGetter: (() => string | null) | null = null;

/**
 * Set the function to get the current auth token
 * Called from AuthContext
 */
export function setTokenGetter(getter: () => Promise<string | null>) {
  tokenGetter = getter;
}

/**
 * Set the function to get the current session ID
 * Called from SessionContext
 */
export function setSessionIdGetter(getter: () => string | null) {
  sessionIdGetter = getter;
}

/**
 * Get the current auth token
 */
async function getToken(): Promise<string | null> {
  if (!tokenGetter) return null;
  return tokenGetter();
}

/**
 * Get the current session ID
 */
function getSessionId(): string | null {
  if (!sessionIdGetter) return null;
  return sessionIdGetter();
}

// ============================================
// Request Helpers
// ============================================

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  timeout?: number;
  skipAuth?: boolean;
  skipSession?: boolean;
  /** Show a toast.error when the request fails. Default: true */
  showErrorToast?: boolean;
  /** Optional success message — if set, shows a toast.success on 2xx */
  successMessage?: string;
}

/**
 * Build headers for a request
 */
async function buildHeaders(options: RequestOptions): Promise<Headers> {
  const headers = new Headers({
    'Content-Type': 'application/json',
    ...options.headers,
  });

  // Add auth token if not skipped
  if (!options.skipAuth) {
    const token = await getToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  // Add session ID if not skipped
  if (!options.skipSession) {
    const sessionId = getSessionId();
    if (sessionId) {
      headers.set('X-Session-ID', sessionId);
    }
  }

  return headers;
}

/**
 * Handle API error responses
 */
async function handleErrorResponse(response: Response): Promise<never> {
  let detail = 'An unexpected error occurred';
  let retryAfter: number | undefined;
  
  // Check Retry-After header
  const retryHeader = response.headers.get('Retry-After');
  if (retryHeader) {
    const parsed = parseInt(retryHeader, 10);
    if (!isNaN(parsed)) retryAfter = parsed;
  }
  
  try {
    const errorBody = await response.json();
    const nestedMsg =
      errorBody?.error && typeof errorBody.error === 'object'
        ? errorBody.error.message
        : typeof errorBody?.error === 'string'
          ? errorBody.error
          : undefined;
    detail = nestedMsg || errorBody.detail || errorBody.message || detail;
    if (errorBody.retryAfter && typeof errorBody.retryAfter === 'number') {
      retryAfter = errorBody.retryAfter;
    }
  } catch {
    // Response body wasn't JSON
    detail = response.statusText || detail;
  }

  throw new ApiRequestError(response.status, detail, retryAfter);
}

/**
 * Create a timeout promise
 */
function createTimeout(ms: number): Promise<never> {
  return new Promise((_, reject) => {
    setTimeout(() => reject(new TimeoutError()), ms);
  });
}

// ============================================
// Main API Client
// ============================================

/**
 * Make an API request
 */
export async function apiRequest<T>(
  endpoint: string,
  options: RequestOptions = {}
): Promise<T> {
  const url = `${API_BASE_URL}${endpoint}`;
  const timeout = options.timeout ?? REQUEST_TIMEOUT;
  const showErrorToast = options.showErrorToast !== false; // default true

  try {
    const headers = await buildHeaders(options);

    const fetchOptions: RequestInit = {
      method: options.method || 'GET',
      headers,
    };

    if (options.body && options.method !== 'GET') {
      fetchOptions.body = JSON.stringify(options.body);
    }

    // Race between fetch and timeout
    const response = await Promise.race([
      fetch(url, fetchOptions),
      createTimeout(timeout),
    ]) as Response;

    if (!response.ok) {
      await handleErrorResponse(response);
    }

    // Handle empty responses (204 No Content)
    if (response.status === 204) {
      if (options.successMessage) toast.success(options.successMessage);
      return undefined as T;
    }

    // Handle responses that might not be JSON
    const contentType = response.headers.get('content-type');
    let result: T;
    if (contentType?.includes('application/json')) {
      result = await response.json();
    } else {
      result = await response.blob() as T;
    }

    if (options.successMessage) toast.success(options.successMessage);
    return result;
  } catch (error) {
    if (error instanceof ApiRequestError) {
      // Handle rate limiting (429)
      if (error.status === 429) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('rate-limit-exceeded', {
            detail: { retryAfter: error.retryAfter || 60, message: error.detail }
          }));
        }
        if (showErrorToast) toast.error("Too many requests — please wait a moment and try again.");
        throw error;
      }
      // Handle unauthorized (401) — redirect to login
      if (error.status === 401 && !options.skipAuth) {
        // Only redirect if we had a token (expired session), not on login/register
        const hadToken = !options.skipAuth && tokenGetter;
        if (hadToken && typeof window !== 'undefined' && !window.location.pathname.startsWith('/login') && !window.location.pathname.startsWith('/register')) {
          toast.error("Session expired — please sign in again.");
          window.location.href = '/login';
          throw error;
        }
      }
      if (showErrorToast) toast.error(error.detail);
      throw error;
    }
    if (error instanceof TimeoutError) {
      if (showErrorToast) toast.error("Request timed out — please try again.");
      throw error;
    }

    // Network errors
    if (error instanceof TypeError && error.message.includes('fetch')) {
      const netError = new NetworkError();
      if (showErrorToast) toast.error(netError.message);
      throw netError;
    }

    throw error;
  }
}

// ============================================
// HTTP Method Shortcuts
// ============================================

export const api = {
  get: <T>(endpoint: string, options?: Omit<RequestOptions, 'method'>) =>
    apiRequest<T>(endpoint, { ...options, method: 'GET' }),

  post: <T>(endpoint: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(endpoint, { ...options, method: 'POST', body }),

  patch: <T>(endpoint: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(endpoint, { ...options, method: 'PATCH', body }),

  put: <T>(endpoint: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(endpoint, { ...options, method: 'PUT', body }),

  delete: <T>(endpoint: string, options?: Omit<RequestOptions, 'method'>) =>
    apiRequest<T>(endpoint, { ...options, method: 'DELETE' }),
};

export const apiClient = api;

// ============================================
// Utility Functions
// ============================================

/**
 * Build query string from params object
 */
export function buildQueryString<T extends object>(params: T): string {
  const searchParams = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.append(key, String(value));
    }
  });

  const queryString = searchParams.toString();
  return queryString ? `?${queryString}` : '';
}

/**
 * Get API URL helper (for backward compatibility)
 */
export function getApiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

/**
 * Get WebSocket URL from the API base (http→ws, https→wss)
 */
export function getWsUrl(path: string): string {
  return `${API_BASE_URL.replace(/^http/, "ws")}${path}`;
}
