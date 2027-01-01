export const MIN_LIMIT = 1;
export const MAX_LIMIT = 50;
export const DEFAULT_LIMIT = 10;
export const DEFAULT_PAGE = 1;

/**
 * Parses and clamps pagination query params safely.
 */
export function parsePagination(query = {}) {
  const rawPage = Number(query.page);
  const rawLimit = Number(query.limit);

  let page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : DEFAULT_PAGE;
  const limit = Number.isFinite(rawLimit)
    ? Math.min(MAX_LIMIT, Math.max(MIN_LIMIT, Math.trunc(rawLimit)))
    : DEFAULT_LIMIT;

  // Support optional opaque cursor encoded as base64url({ offset })
  if (typeof query.cursor === 'string' && query.cursor.length > 0 && !query.page) {
    const decoded = decodeCursor(query.cursor);
    if (decoded !== null && decoded >= 0) {
      page = Math.floor(decoded / limit) + 1;
    }
  }

  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

export function encodeCursor(offset) {
  return Buffer.from(JSON.stringify({ offset }), 'utf8').toString('base64url');
}

export function decodeCursor(cursor) {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (Number.isInteger(parsed?.offset) && parsed.offset >= 0) {
      return parsed.offset;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Builds a consistent paginated API envelope.
 */
export function buildPaginatedResponse(items, total, { page, limit }) {
  const safeTotal = Math.max(0, Number(total) || 0);
  const totalPages = safeTotal === 0 ? 0 : Math.ceil(safeTotal / limit);
  const hasNext = page < totalPages;
  const hasPrev = page > 1 && totalPages > 0;
  const nextCursor = hasNext ? encodeCursor(page * limit) : null;

  return {
    items,
    page,
    limit,
    total: safeTotal,
    totalPages,
    hasNext,
    hasPrev,
    nextCursor,
  };
}
