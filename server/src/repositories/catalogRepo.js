import { buildPaginatedResponse, parsePagination } from '../lib/pagination.js';
import { SEED_CASES, SEED_SERVICES } from './seedData.js';

// Strict allowlists — zero dynamic interpolation of user input into SQL
const SERVICE_SORT_MAP = Object.freeze({
  sort_order: 's.sort_order ASC, s.title ASC',
  title: 's.title ASC',
  category: 's.category ASC, s.sort_order ASC',
  newest: 's.created_at DESC',
});

const CASE_SORT_MAP = Object.freeze({
  sort_order: 'c.sort_order ASC, c.industry ASC',
  industry: 'c.industry ASC',
  newest: 'c.created_at DESC',
});

/**
 * Catalog repository serving Services (+ deliverables) and Case Results (+ tags).
 *
 * PostgreSQL implementation eliminates N+1 queries by aggregating child rows
 * in a SINGLE batched query via LEFT JOIN + json_agg(...).
 * In-memory implementation mirrors the exact same contract for zero-dependency runs.
 */
export function createCatalogRepository({ db = null } = {}) {
  const memServices = SEED_SERVICES.map((s) => ({
    ...s,
    deliverables: [...s.deliverables],
  }));
  const memCases = SEED_CASES.map((c) => ({
    ...c,
    stack: [...c.stack],
    tags: [...c.stack],
  }));

  async function listServices({ q = '', category = '', page, limit, sort = 'sort_order' } = {}) {
    const paging = parsePagination({ page, limit });
    const search = String(q || '').trim().slice(0, 120);
    const cat = String(category || '').trim().toLowerCase().slice(0, 60);
    const orderSql = SERVICE_SORT_MAP[sort] || SERVICE_SORT_MAP.sort_order;

    if (db) {
      const conditions = [];
      const params = [];

      if (search) {
        params.push(`%${search}%`);
        const idx = params.length;
        conditions.push(
          `(s.title ILIKE $${idx} OR s.summary ILIKE $${idx} OR s.badge ILIKE $${idx} OR EXISTS (SELECT 1 FROM service_deliverables sd2 WHERE sd2.service_id = s.id AND sd2.label ILIKE $${idx}))`
        );
      }

      if (cat) {
        params.push(cat);
        conditions.push(`LOWER(s.category) = $${params.length}`);
      }

      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const countRes = await db.query(
        `SELECT COUNT(*)::int AS total FROM services s ${whereSql}`,
        params,
        'services.count'
      );
      const total = countRes.rows[0]?.total || 0;

      if (total === 0) {
        return buildPaginatedResponse([], 0, paging);
      }

      const listParams = [...params, paging.limit, paging.offset];
      const limitIdx = params.length + 1;
      const offsetIdx = params.length + 2;

      // Single batched query: eliminates N+1 queries for deliverables
      const dataRes = await db.query(
        `SELECT
           s.id,
           s.slug,
           s.badge,
           s.category,
           s.title,
           s.summary,
           s.sort_order AS "sortOrder",
           COALESCE(
             json_agg(sd.label ORDER BY sd.sort_order ASC) FILTER (WHERE sd.id IS NOT NULL),
             '[]'::json
           ) AS deliverables
         FROM services s
         LEFT JOIN service_deliverables sd ON sd.service_id = s.id
         ${whereSql}
         GROUP BY s.id
         ORDER BY ${orderSql}
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        listParams,
        'services.list_batched'
      );

      return buildPaginatedResponse(dataRes.rows, total, paging);
    }

    // In-memory adapter (exact same filtering, sorting, and response shape)
    const lowerSearch = search.toLowerCase();
    let filtered = memServices.filter((s) => {
      if (cat && s.category.toLowerCase() !== cat) return false;
      if (!lowerSearch) return true;
      return (
        s.title.toLowerCase().includes(lowerSearch) ||
        s.summary.toLowerCase().includes(lowerSearch) ||
        s.badge.toLowerCase().includes(lowerSearch) ||
        s.deliverables.some((d) => d.toLowerCase().includes(lowerSearch))
      );
    });

    if (sort === 'title') {
      filtered = [...filtered].sort((a, b) => a.title.localeCompare(b.title));
    } else if (sort === 'category') {
      filtered = [...filtered].sort(
        (a, b) => a.category.localeCompare(b.category) || a.sortOrder - b.sortOrder
      );
    } else {
      filtered = [...filtered].sort((a, b) => a.sortOrder - b.sortOrder);
    }

    const total = filtered.length;
    const items = filtered.slice(paging.offset, paging.offset + paging.limit);
    return buildPaginatedResponse(items, total, paging);
  }

  async function listCases({ q = '', page, limit, sort = 'sort_order' } = {}) {
    const paging = parsePagination({ page, limit });
    const search = String(q || '').trim().slice(0, 120);
    const orderSql = CASE_SORT_MAP[sort] || CASE_SORT_MAP.sort_order;

    if (db) {
      const conditions = [];
      const params = [];

      if (search) {
        params.push(`%${search}%`);
        const idx = params.length;
        conditions.push(
          `(c.industry ILIKE $${idx} OR c.role ILIKE $${idx} OR c.problem ILIKE $${idx} OR c.outcome ILIKE $${idx} OR c.metric ILIKE $${idx} OR EXISTS (SELECT 1 FROM case_tags ct2 WHERE ct2.case_id = c.id AND ct2.tag ILIKE $${idx}))`
        );
      }

      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const countRes = await db.query(
        `SELECT COUNT(*)::int AS total FROM case_results c ${whereSql}`,
        params,
        'cases.count'
      );
      const total = countRes.rows[0]?.total || 0;

      if (total === 0) {
        return buildPaginatedResponse([], 0, paging);
      }

      const listParams = [...params, paging.limit, paging.offset];
      const limitIdx = params.length + 1;
      const offsetIdx = params.length + 2;

      // Single batched query: eliminates N+1 queries for tags
      const dataRes = await db.query(
        `SELECT
           c.id,
           c.slug,
           c.industry,
           c.role,
           c.problem,
           c.outcome,
           c.metric,
           c.sort_order AS "sortOrder",
           COALESCE(
             json_agg(ct.tag ORDER BY ct.tag ASC) FILTER (WHERE ct.id IS NOT NULL),
             '[]'::json
           ) AS stack,
           COALESCE(
             json_agg(ct.tag ORDER BY ct.tag ASC) FILTER (WHERE ct.id IS NOT NULL),
             '[]'::json
           ) AS tags
         FROM case_results c
         LEFT JOIN case_tags ct ON ct.case_id = c.id
         ${whereSql}
         GROUP BY c.id
         ORDER BY ${orderSql}
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        listParams,
        'cases.list_batched'
      );

      return buildPaginatedResponse(dataRes.rows, total, paging);
    }

    const lowerSearch = search.toLowerCase();
    let filtered = memCases.filter((c) => {
      if (!lowerSearch) return true;
      return (
        c.industry.toLowerCase().includes(lowerSearch) ||
        c.role.toLowerCase().includes(lowerSearch) ||
        c.problem.toLowerCase().includes(lowerSearch) ||
        c.outcome.toLowerCase().includes(lowerSearch) ||
        c.metric.toLowerCase().includes(lowerSearch) ||
        c.stack.some((t) => t.toLowerCase().includes(lowerSearch))
      );
    });

    if (sort === 'industry') {
      filtered = [...filtered].sort((a, b) => a.industry.localeCompare(b.industry));
    } else {
      filtered = [...filtered].sort((a, b) => a.sortOrder - b.sortOrder);
    }

    const total = filtered.length;
    const items = filtered.slice(paging.offset, paging.offset + paging.limit);
    return buildPaginatedResponse(items, total, paging);
  }

  return {
    mode: db ? 'postgres' : 'memory',
    listServices,
    listCases,
  };
}
