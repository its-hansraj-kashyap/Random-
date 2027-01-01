import { CASE_RESULTS, SERVICES } from '../data/siteData';

// Only same-origin default ('') or explicit public API base URL. Zero secrets in frontend.
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const DEFAULT_TIMEOUT_MS = 6000;

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'API_ERROR', details = null, retryAfter = null, isNetworkError = false } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.retryAfter = retryAfter;
    this.isNetworkError = isNetworkError;
  }
}

export function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Cryptographically random fallback for older browsers
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function buildUrl(path, params) {
  const qs = new URLSearchParams();
  if (params) {
    for (const [key, val] of Object.entries(params)) {
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        qs.set(key, String(val).trim());
      }
    }
  }
  const queryStr = qs.toString();
  return `${API_BASE_URL}${path}${queryStr ? `?${queryStr}` : ''}`;
}

function extractRetryAfter(res) {
  const header = res.headers.get('Retry-After');
  if (!header) return null;
  const num = Number(header);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

async function parseJsonSafe(res) {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return { isJson: false, data: null };
  }
  try {
    const data = await res.json();
    return { isJson: true, data };
  } catch {
    return { isJson: false, data: null };
  }
}

export async function apiRequest(
  path,
  { method = 'GET', params, body, headers = {}, timeoutMs = DEFAULT_TIMEOUT_MS, signal } = {}
) {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timer);
      throw new DOMException('Request aborted', 'AbortError');
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const url = buildUrl(path, params);
    const requestHeaders = {
      Accept: 'application/json',
      ...headers,
    };
    if (body !== undefined) {
      requestHeaders['Content-Type'] = 'application/json';
    }

    const res = await fetch(url, {
      method,
      headers: requestHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'include',
      signal: controller.signal,
    });

    const { isJson, data } = await parseJsonSafe(res);
    const retryAfter = extractRetryAfter(res);

    if (!res.ok) {
      const isGatewayUnreachable = res.status === 502 || res.status === 503 || res.status === 504;
      const isSpaHtml404 = res.status === 404 && !isJson;
      const message =
        data?.error?.message ||
        data?.message ||
        (res.status === 429
          ? `Rate limit exceeded. Please retry${retryAfter ? ` in ${retryAfter}s` : ' shortly'}.`
          : res.status === 401
            ? 'Authentication required.'
            : res.status === 403
              ? 'You do not have permission for this action.'
              : isGatewayUnreachable || isSpaHtml404
                ? 'API server is currently unreachable.'
                : `Request failed (HTTP ${res.status}).`);

      throw new ApiError(message, {
        status: res.status,
        code: data?.error?.code || (isSpaHtml404 ? 'API_UNREACHABLE' : `HTTP_${res.status}`),
        details: data?.error?.details || data?.details || null,
        retryAfter,
        isNetworkError: isGatewayUnreachable || isSpaHtml404,
      });
    }

    if (!isJson && res.status !== 204) {
      throw new ApiError('Unexpected non-JSON response from API server.', {
        status: res.status,
        code: 'API_UNREACHABLE',
        isNetworkError: true,
      });
    }

    return {
      data,
      status: res.status,
      headers: res.headers,
    };
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    if (err?.name === 'AbortError') {
      if (timedOut) {
        throw new ApiError(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`, {
          status: 504,
          code: 'TIMEOUT',
          isNetworkError: true,
        });
      }
      throw err;
    }
    throw new ApiError('Unable to reach the API server. Check your connection and try again.', {
      status: 0,
      code: 'NETWORK_ERROR',
      isNetworkError: true,
    });
  } finally {
    clearTimeout(timer);
    if (signal) {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

function paginateLocal(items, page = 1, limit = 6) {
  const safeLimit = Math.max(1, Math.min(50, limit));
  const total = items.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / safeLimit);
  const safePage = totalPages === 0 ? 1 : Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * safeLimit;
  return {
    items: items.slice(start, start + safeLimit),
    page: safePage,
    limit: safeLimit,
    total,
    totalPages,
    hasNext: safePage < totalPages,
    hasPrev: safePage > 1 && totalPages > 0,
  };
}

function normalizeService(item) {
  const deliverables = Array.isArray(item.deliverables)
    ? item.deliverables.map((d) => (typeof d === 'string' ? d : d?.label || '')).filter(Boolean)
    : [];
  return {
    id: item.slug || item.id,
    badge: item.badge || 'Capability',
    category: item.category || 'Platform',
    title: item.title || '',
    summary: item.summary || '',
    deliverables,
  };
}

function normalizeCase(item) {
  const rawStack = Array.isArray(item.stack)
    ? item.stack
    : Array.isArray(item.tags)
      ? item.tags
      : [];
  const stack = rawStack.map((t) => (typeof t === 'string' ? t : t?.tag || '')).filter(Boolean);
  return {
    id: item.slug || item.id || item.industry,
    industry: item.industry || '',
    role: item.role || '',
    problem: item.problem || '',
    outcome: item.outcome || '',
    metric: item.metric || '',
    stack,
  };
}

export function normalizeInquiry(item) {
  if (!item) return null;
  return {
    id: item.id,
    name: item.name || '',
    company: item.company || '',
    email: item.email || '',
    jobTitle: item.jobTitle ?? item.job_title ?? '',
    service: item.service || '',
    message: item.message || '',
    status: item.status || 'new',
    notificationStatus: item.notificationStatus ?? item.notification_status ?? 'pending',
    version: item.version ?? 1,
    createdAt: item.createdAt ?? item.created_at ?? new Date().toISOString(),
    updatedAt: item.updatedAt ?? item.updated_at ?? item.createdAt ?? item.created_at ?? new Date().toISOString(),
  };
}

/**
 * Fetches paginated & filtered capabilities from /api/v1/services.
 * Falls back to local siteData seed ONLY when the API server is unreachable.
 */
export async function fetchServices({ q = '', category = '', page = 1, limit = 6, signal } = {}) {
  try {
    const res = await apiRequest('/api/v1/services', {
      params: { q, category: category === 'All' ? '' : category, page, limit },
      signal,
    });
    const payload = res.data || {};
    const items = Array.isArray(payload.items) ? payload.items.map(normalizeService) : [];
    return {
      items,
      page: payload.page ?? page,
      limit: payload.limit ?? limit,
      total: payload.total ?? items.length,
      totalPages: payload.totalPages ?? (items.length ? 1 : 0),
      hasNext: Boolean(payload.hasNext),
      hasPrev: Boolean(payload.hasPrev),
      cacheStatus: res.headers.get('X-Cache') || null,
      source: 'api',
    };
  } catch (err) {
    if (err?.name === 'AbortError' || !err?.isNetworkError) {
      throw err;
    }
    const query = q.trim().toLowerCase();
    const cat = category && category !== 'All' ? category.toLowerCase() : '';
    const filtered = SERVICES.filter((svc) => {
      if (cat && (svc.category || '').toLowerCase() !== cat) return false;
      if (!query) return true;
      const haystack = `${svc.title} ${svc.badge} ${svc.category} ${svc.summary} ${svc.deliverables.join(' ')}`.toLowerCase();
      return haystack.includes(query);
    });
    return {
      ...paginateLocal(filtered, page, limit),
      cacheStatus: null,
      source: 'seed',
    };
  }
}

/**
 * Fetches paginated & filtered case results from /api/v1/cases.
 * Falls back to local siteData seed ONLY when the API server is unreachable.
 */
export async function fetchCases({ q = '', page = 1, limit = 3, signal } = {}) {
  try {
    const res = await apiRequest('/api/v1/cases', {
      params: { q, page, limit },
      signal,
    });
    const payload = res.data || {};
    const items = Array.isArray(payload.items) ? payload.items.map(normalizeCase) : [];
    return {
      items,
      page: payload.page ?? page,
      limit: payload.limit ?? limit,
      total: payload.total ?? items.length,
      totalPages: payload.totalPages ?? (items.length ? 1 : 0),
      hasNext: Boolean(payload.hasNext),
      hasPrev: Boolean(payload.hasPrev),
      cacheStatus: res.headers.get('X-Cache') || null,
      source: 'api',
    };
  } catch (err) {
    if (err?.name === 'AbortError' || !err?.isNetworkError) {
      throw err;
    }
    const query = q.trim().toLowerCase();
    const filtered = CASE_RESULTS.filter((c) => {
      if (!query) return true;
      const haystack = `${c.industry} ${c.role} ${c.problem} ${c.outcome} ${c.metric} ${c.stack.join(' ')}`.toLowerCase();
      return haystack.includes(query);
    });
    return {
      ...paginateLocal(filtered, page, limit),
      cacheStatus: null,
      source: 'seed',
    };
  }
}

export async function submitInquiry(payload, { idempotencyKey, signal } = {}) {
  const res = await apiRequest('/api/v1/inquiries', {
    method: 'POST',
    body: payload,
    headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
    signal,
  });
  return {
    inquiry: normalizeInquiry(res.data?.inquiry || res.data),
    replayed: res.headers.get('Idempotent-Replayed') === 'true',
    status: res.status,
  };
}

export async function login(credentials, { signal } = {}) {
  const res = await apiRequest('/api/v1/auth/login', {
    method: 'POST',
    body: credentials,
    signal,
  });
  return res.data?.user || res.data;
}

export async function logout({ signal } = {}) {
  await apiRequest('/api/v1/auth/logout', { method: 'POST', signal });
}

export async function fetchCurrentUser({ signal } = {}) {
  const res = await apiRequest('/api/v1/auth/me', { signal });
  return res.data?.user || res.data;
}

export async function fetchInquiries({ status = '', q = '', page = 1, limit = 8, signal } = {}) {
  const res = await apiRequest('/api/v1/inquiries', {
    params: { status: status === 'all' ? '' : status, q, page, limit },
    signal,
  });
  const payload = res.data || {};
  const items = Array.isArray(payload.items) ? payload.items.map(normalizeInquiry) : [];
  return {
    items,
    page: payload.page ?? page,
    limit: payload.limit ?? limit,
    total: payload.total ?? items.length,
    totalPages: payload.totalPages ?? (items.length ? 1 : 0),
    hasNext: Boolean(payload.hasNext),
    hasPrev: Boolean(payload.hasPrev),
  };
}

export async function updateInquiryStatus(id, status, { version, signal } = {}) {
  const res = await apiRequest(`/api/v1/inquiries/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: version !== undefined ? { status, version } : { status },
    signal,
  });
  return normalizeInquiry(res.data?.inquiry || res.data);
}

export async function deleteInquiry(id, { signal } = {}) {
  await apiRequest(`/api/v1/inquiries/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    signal,
  });
}

export async function flushCache({ signal } = {}) {
  const res = await apiRequest('/api/v1/cache/flush', {
    method: 'POST',
    signal,
  });
  return res.data;
}
