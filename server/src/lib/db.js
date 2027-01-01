import pg from 'pg';
import { withSpan } from '../telemetry.js';

const { Pool } = pg;

/**
 * Creates a PostgreSQL pool wrapper with statement_timeout enforcement
 * and OpenTelemetry query spans.
 */
export function createDatabase({ databaseUrl, statementTimeoutMs = 4000, logger }) {
  if (!databaseUrl) {
    return null;
  }

  const pool = new Pool({
    connectionString: databaseUrl,
    max: 15,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 3000,
    statement_timeout: statementTimeoutMs,
  });

  pool.on('error', (err) => {
    logger?.error({ err: err.message }, 'Unexpected PostgreSQL pool error');
  });

  async function query(text, params = [], operation = 'query') {
    return withSpan(
      `db.${operation}`,
      { 'db.system': 'postgresql', 'db.operation': operation },
      async () => pool.query(text, params)
    );
  }

  async function ping() {
    try {
      await query('SELECT 1 AS ok', [], 'ping');
      return { ok: true, mode: 'postgres' };
    } catch (err) {
      return { ok: false, mode: 'postgres', error: err.message };
    }
  }

  async function close() {
    await pool.end();
  }

  return {
    mode: 'postgres',
    pool,
    query,
    ping,
    close,
  };
}
