import crypto from 'node:crypto';
import { buildPaginatedResponse, parsePagination } from '../lib/pagination.js';
import { hashPassword } from '../lib/password.js';

export const ALLOWED_INQUIRY_STATUSES = Object.freeze([
  'new',
  'reviewing',
  'scheduled',
  'closed',
]);

const INQUIRY_SORT_MAP = Object.freeze({
  created_desc: 'created_at DESC',
  created_asc: 'created_at ASC',
  status: 'status ASC, created_at DESC',
  company: 'company ASC, created_at DESC',
});

function mapPgInquiry(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    company: row.company,
    email: row.email,
    jobTitle: row.job_title,
    service: row.service,
    message: row.message,
    status: row.status,
    notificationStatus: row.notification_status,
    internalNotes: row.internal_notes,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Inquiry, User, and Audit Log repository.
 * Uses 100% parameterized SQL ($1, $2, ...) with optimistic version locking on Postgres,
 * and matches the exact same interface in the in-memory adapter for tests/standalone dev.
 */
export async function createInquiryRepository({ db = null, config } = {}) {
  const memUsers = new Map(); // lowercase email -> user record
  const memInquiries = new Map(); // id -> inquiry record
  const memAuditLogs = [];

  if (!db) {
    // Seed demo accounts using real Argon2id hashes (dev/test passwords ONLY when NODE_ENV !== 'production')
    const seedSpecs = [
      {
        id: '00000000-0000-4000-8000-000000000001',
        email: config.SEED_ADMIN_EMAIL,
        fullName: 'BITA Admin',
        role: 'admin',
        password: config.SEED_ADMIN_PASSWORD,
      },
      {
        id: '00000000-0000-4000-8000-000000000002',
        email: config.SEED_EDITOR_EMAIL,
        fullName: 'BITA Editor',
        role: 'editor',
        password: config.SEED_EDITOR_PASSWORD,
      },
      {
        id: '00000000-0000-4000-8000-000000000003',
        email: config.SEED_VIEWER_EMAIL,
        fullName: 'BITA Viewer',
        role: 'viewer',
        password: config.SEED_VIEWER_PASSWORD,
      },
    ];

    for (const spec of seedSpecs) {
      if (!spec.password) continue;
      const passwordHash = await hashPassword(spec.password);
      const now = new Date().toISOString();
      memUsers.set(spec.email.toLowerCase(), {
        id: spec.id,
        email: spec.email.toLowerCase(),
        fullName: spec.fullName,
        role: spec.role,
        passwordHash,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  async function findUserByEmail(email) {
    const normalized = String(email || '').trim().toLowerCase();
    if (!normalized) return null;

    if (db) {
      const res = await db.query(
        `SELECT id, email, password_hash AS "passwordHash", full_name AS "fullName",
                role, is_active AS "isActive", created_at AS "createdAt", updated_at AS "updatedAt"
         FROM users
         WHERE LOWER(email) = $1
         LIMIT 1`,
        [normalized],
        'users.find_by_email'
      );
      return res.rows[0] || null;
    }

    const user = memUsers.get(normalized);
    return user ? { ...user } : null;
  }

  async function createInquiry({
    name,
    company,
    email,
    jobTitle = '',
    service,
    message,
    notificationStatus = 'pending',
  }) {
    if (db) {
      const res = await db.query(
        `INSERT INTO inquiries (name, company, email, job_title, service, message, notification_status)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, name, company, email, job_title, service, message, status,
                   notification_status, internal_notes, version, created_at, updated_at`,
        [name, company, email, jobTitle, service, message, notificationStatus],
        'inquiries.create'
      );
      return mapPgInquiry(res.rows[0]);
    }

    const now = new Date().toISOString();
    const record = {
      id: crypto.randomUUID(),
      name,
      company,
      email,
      jobTitle,
      service,
      message,
      status: 'new',
      notificationStatus,
      internalNotes: '',
      version: 1,
      createdAt: now,
      updatedAt: now,
    };
    memInquiries.set(record.id, record);
    return { ...record };
  }

  async function getInquiryById(id) {
    if (!id) return null;
    if (db) {
      const res = await db.query(
        `SELECT id, name, company, email, job_title, service, message, status,
                notification_status, internal_notes, version, created_at, updated_at
         FROM inquiries
         WHERE id = $1
         LIMIT 1`,
        [id],
        'inquiries.get_by_id'
      );
      return mapPgInquiry(res.rows[0]);
    }

    const record = memInquiries.get(id);
    return record ? { ...record } : null;
  }

  async function listInquiries({ status = '', q = '', page, limit, sort = 'created_desc' } = {}) {
    const paging = parsePagination({ page, limit });
    const safeStatus = ALLOWED_INQUIRY_STATUSES.includes(status) ? status : '';
    const search = String(q || '').trim().slice(0, 120);
    const orderSql = INQUIRY_SORT_MAP[sort] || INQUIRY_SORT_MAP.created_desc;

    if (db) {
      const conditions = [];
      const params = [];

      if (safeStatus) {
        params.push(safeStatus);
        conditions.push(`status = $${params.length}`);
      }
      if (search) {
        params.push(`%${search}%`);
        const idx = params.length;
        conditions.push(
          `(name ILIKE $${idx} OR company ILIKE $${idx} OR email ILIKE $${idx} OR service ILIKE $${idx})`
        );
      }

      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const countRes = await db.query(
        `SELECT COUNT(*)::int AS total FROM inquiries ${whereSql}`,
        params,
        'inquiries.count'
      );
      const total = countRes.rows[0]?.total || 0;
      if (total === 0) {
        return buildPaginatedResponse([], 0, paging);
      }

      const listParams = [...params, paging.limit, paging.offset];
      const dataRes = await db.query(
        `SELECT id, name, company, email, job_title, service, message, status,
                notification_status, internal_notes, version, created_at, updated_at
         FROM inquiries
         ${whereSql}
         ORDER BY ${orderSql}
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        listParams,
        'inquiries.list'
      );
      return buildPaginatedResponse(dataRes.rows.map(mapPgInquiry), total, paging);
    }

    const lowerSearch = search.toLowerCase();
    let list = Array.from(memInquiries.values()).filter((inq) => {
      if (safeStatus && inq.status !== safeStatus) return false;
      if (!lowerSearch) return true;
      return (
        inq.name.toLowerCase().includes(lowerSearch) ||
        inq.company.toLowerCase().includes(lowerSearch) ||
        inq.email.toLowerCase().includes(lowerSearch) ||
        inq.service.toLowerCase().includes(lowerSearch)
      );
    });

    if (sort === 'created_asc') {
      list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    } else if (sort === 'status') {
      list.sort((a, b) => a.status.localeCompare(b.status) || b.createdAt.localeCompare(a.createdAt));
    } else if (sort === 'company') {
      list.sort((a, b) => a.company.localeCompare(b.company));
    } else {
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    const total = list.length;
    const items = list.slice(paging.offset, paging.offset + paging.limit).map((r) => ({ ...r }));
    return buildPaginatedResponse(items, total, paging);
  }

  async function updateInquiry(id, patch = {}) {
    const { status, internalNotes, notificationStatus, expectedVersion } = patch;

    if (db) {
      const sets = [];
      const params = [];

      if (status !== undefined) {
        params.push(status);
        sets.push(`status = $${params.length}`);
      }
      if (internalNotes !== undefined) {
        params.push(internalNotes);
        sets.push(`internal_notes = $${params.length}`);
      }
      if (notificationStatus !== undefined) {
        params.push(notificationStatus);
        sets.push(`notification_status = $${params.length}`);
      }
      if (sets.length === 0) {
        return { inquiry: await getInquiryById(id), conflict: false };
      }

      sets.push('version = version + 1');
      params.push(id);
      const idIdx = params.length;

      let whereSql = `id = $${idIdx}`;
      if (Number.isInteger(expectedVersion)) {
        params.push(expectedVersion);
        whereSql += ` AND version = $${params.length}`;
      }

      const res = await db.query(
        `UPDATE inquiries
         SET ${sets.join(', ')}
         WHERE ${whereSql}
         RETURNING id, name, company, email, job_title, service, message, status,
                   notification_status, internal_notes, version, created_at, updated_at`,
        params,
        'inquiries.update'
      );

      if (res.rowCount === 0) {
        if (Number.isInteger(expectedVersion)) {
          const exists = await getInquiryById(id);
          if (exists) {
            return { inquiry: null, conflict: true, current: exists };
          }
        }
        return { inquiry: null, conflict: false };
      }
      return { inquiry: mapPgInquiry(res.rows[0]), conflict: false };
    }

    const existing = memInquiries.get(id);
    if (!existing) {
      return { inquiry: null, conflict: false };
    }
    if (Number.isInteger(expectedVersion) && existing.version !== expectedVersion) {
      return { inquiry: null, conflict: true, current: { ...existing } };
    }

    const updated = {
      ...existing,
      ...(status !== undefined ? { status } : {}),
      ...(internalNotes !== undefined ? { internalNotes } : {}),
      ...(notificationStatus !== undefined ? { notificationStatus } : {}),
      version: existing.version + 1,
      updatedAt: new Date().toISOString(),
    };
    memInquiries.set(id, updated);
    return { inquiry: { ...updated }, conflict: false };
  }

  async function deleteInquiry(id) {
    if (db) {
      const res = await db.query(
        `DELETE FROM inquiries WHERE id = $1 RETURNING id`,
        [id],
        'inquiries.delete'
      );
      return res.rowCount > 0;
    }
    return memInquiries.delete(id);
  }

  async function recordAuditLog({
    actorId = null,
    actorEmail = null,
    action,
    resourceType,
    resourceId = null,
    metadata = {},
    reqId = null,
    ipAddress = null,
  }) {
    if (db) {
      await db.query(
        `INSERT INTO audit_logs (actor_id, actor_email, action, resource_type, resource_id, metadata, req_id, ip_address)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)`,
        [actorId, actorEmail, action, resourceType, resourceId, JSON.stringify(metadata), reqId, ipAddress],
        'audit_logs.insert'
      );
      return;
    }

    memAuditLogs.unshift({
      id: crypto.randomUUID(),
      actorId,
      actorEmail,
      action,
      resourceType,
      resourceId,
      metadata,
      reqId,
      ipAddress,
      createdAt: new Date().toISOString(),
    });
    if (memAuditLogs.length > 1000) memAuditLogs.pop();
  }

  async function countInquiries() {
    if (db) {
      const res = await db.query(`SELECT COUNT(*)::int AS total FROM inquiries`, [], 'inquiries.count_all');
      return res.rows[0]?.total || 0;
    }
    return memInquiries.size;
  }

  return {
    mode: db ? 'postgres' : 'memory',
    findUserByEmail,
    createInquiry,
    getInquiryById,
    listInquiries,
    updateInquiry,
    deleteInquiry,
    recordAuditLog,
    countInquiries,
    getAuditLogs: () => [...memAuditLogs],
  };
}
