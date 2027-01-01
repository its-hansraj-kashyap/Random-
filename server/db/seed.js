import { loadConfig } from '../src/config.js';
import { createDatabase } from '../src/lib/db.js';
import { createLogger } from '../src/lib/logger.js';
import { hashPassword } from '../src/lib/password.js';
import { SEED_CASES, SEED_SERVICES } from '../src/repositories/seedData.js';

/**
 * Idempotent PostgreSQL seed script using parameterized queries and Argon2id hashes.
 */
async function seed() {
  const config = loadConfig();
  const logger = createLogger({ level: config.LOG_LEVEL, service: 'bita-cloud-seed' });

  if (!config.DATABASE_URL) {
    logger.info('DATABASE_URL is not set — skipping PostgreSQL seed (in-memory adapter auto-seeds)');
    return;
  }

  const db = createDatabase({
    databaseUrl: config.DATABASE_URL,
    statementTimeoutMs: config.PG_STATEMENT_TIMEOUT_MS,
    logger,
  });

  try {
    // Seed RBAC demo accounts
    const users = [
      { email: config.SEED_ADMIN_EMAIL, fullName: 'BITA Admin', role: 'admin', password: config.SEED_ADMIN_PASSWORD },
      { email: config.SEED_EDITOR_EMAIL, fullName: 'BITA Editor', role: 'editor', password: config.SEED_EDITOR_PASSWORD },
      { email: config.SEED_VIEWER_EMAIL, fullName: 'BITA Viewer', role: 'viewer', password: config.SEED_VIEWER_PASSWORD },
    ];

    for (const u of users) {
      if (!u.password) {
        logger.warn({ email: u.email, role: u.role }, 'Skipping seed user without password env var');
        continue;
      }
      const passwordHash = await hashPassword(u.password);
      await db.query(
        `INSERT INTO users (email, password_hash, full_name, role)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO NOTHING`,
        [u.email.toLowerCase(), passwordHash, u.fullName, u.role],
        'seed.user'
      );
    }

    // Seed services + deliverables
    for (const s of SEED_SERVICES) {
      const svcRes = await db.query(
        `INSERT INTO services (slug, badge, category, title, summary, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (slug) DO UPDATE
           SET badge = EXCLUDED.badge,
               category = EXCLUDED.category,
               title = EXCLUDED.title,
               summary = EXCLUDED.summary,
               sort_order = EXCLUDED.sort_order
         RETURNING id`,
        [s.slug, s.badge, s.category, s.title, s.summary, s.sortOrder],
        'seed.service'
      );
      const serviceId = svcRes.rows[0].id;
      for (let i = 0; i < s.deliverables.length; i += 1) {
        await db.query(
          `INSERT INTO service_deliverables (service_id, label, sort_order)
           VALUES ($1, $2, $3)
           ON CONFLICT (service_id, label) DO NOTHING`,
          [serviceId, s.deliverables[i], i + 1],
          'seed.service_deliverable'
        );
      }
    }

    // Seed case results + tags
    for (const c of SEED_CASES) {
      const caseRes = await db.query(
        `INSERT INTO case_results (slug, industry, role, problem, outcome, metric, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (slug) DO UPDATE
           SET industry = EXCLUDED.industry,
               role = EXCLUDED.role,
               problem = EXCLUDED.problem,
               outcome = EXCLUDED.outcome,
               metric = EXCLUDED.metric,
               sort_order = EXCLUDED.sort_order
         RETURNING id`,
        [c.slug, c.industry, c.role, c.problem, c.outcome, c.metric, c.sortOrder],
        'seed.case'
      );
      const caseId = caseRes.rows[0].id;
      for (const tag of c.stack) {
        await db.query(
          `INSERT INTO case_tags (case_id, tag)
           VALUES ($1, $2)
           ON CONFLICT (case_id, tag) DO NOTHING`,
          [caseId, tag],
          'seed.case_tag'
        );
      }
    }

    logger.info('PostgreSQL seed completed successfully');
  } finally {
    await db.close();
  }
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
