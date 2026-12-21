import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import pg from 'pg';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load env files if DATABASE_URL is missing
if (!process.env.DATABASE_URL) {
  const rootDir = path.resolve(__dirname, '..');
  const envFiles = ['.env.development.local', '.env.local', '.env'];
  for (const envFile of envFiles) {
    const fullPath = path.join(rootDir, envFile);
    if (fs.existsSync(fullPath)) {
      const content = fs.readFileSync(fullPath, 'utf8');
      for (const line of content.split('\n')) {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
          const idx = trimmed.indexOf('=');
          const key = trimmed.slice(0, idx).trim();
          let val = trimmed.slice(idx + 1).trim();
          if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
          if (!process.env[key]) process.env[key] = val;
        }
      }
    }
  }
}

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.log('[Migrate] Nenhuma DATABASE_URL encontrada. Pulando migração remota (modo offline).');
  process.exit(0);
}

const client = new pg.Client({
  connectionString,
  ssl: connectionString.includes('sslmode=require') || connectionString.includes('render.com') || connectionString.includes('neon.tech')
    ? { rejectUnauthorized: false }
    : undefined,
});

async function runMigrations() {
  console.log('[Migrate] Conectando ao PostgreSQL...');
  await client.connect();

  const LOCK_ID = 987654321;
  try {
    console.log('[Migrate] Solicitando advisory lock...');
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_ID]);

    // Ensure schema_migrations table exists
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        version TEXT PRIMARY KEY,
        checksum TEXT NOT NULL,
        executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    // Bootstrap de banco novo: as migrações 0000+ pressupõem o schema base
    // (profiles/projects/...), criado historicamente pelos SQLs de database/.
    // Em banco vazio, aplica a base idempotente antes das migrações.
    const baseCheck = await client.query(
      "SELECT to_regclass('public.profiles') AS profiles, to_regclass('public.projects') AS projects, to_regclass('public.commercial_orders') AS commercial_orders, to_regclass('public.support_tickets') AS support_tickets, to_regclass('public.partner_profiles') AS partner_profiles",
    );
    if (!baseCheck.rows[0].profiles || !baseCheck.rows[0].projects || !baseCheck.rows[0].commercial_orders || !baseCheck.rows[0].support_tickets || !baseCheck.rows[0].partner_profiles) {
      console.log('[Migrate] Banco sem schema base completo detectado. Aplicando bootstrap (local-auth, projects, commercial-catalog, local-support)...');
      const databaseDir = path.resolve(__dirname, '../database');
      // Ordem do bootstrap (dependências cruzadas entre os SQLs históricos):
      // local-auth (profiles) -> commercial_addons (DDL da 0001, exigida pelo
      // commercial-catalog) -> commercial-catalog (commercial_orders, exigida
      // pelo runtime) -> bootstrap-runtime (projects/files/... do
      // ensureAppSchema) -> local-support (referencia commercial_services).
      await client.query(fs.readFileSync(path.join(databaseDir, 'local-auth.sql'), 'utf8'));
      await client.query(`
        CREATE EXTENSION IF NOT EXISTS pgcrypto;
        CREATE TABLE IF NOT EXISTS public.projects (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          template TEXT,
          segment TEXT NOT NULL DEFAULT 'Geral',
          status TEXT NOT NULL DEFAULT 'aguardando-briefing',
          plan TEXT NOT NULL DEFAULT 'Pro',
          site_url TEXT,
          preview_url TEXT,
          domain TEXT,
          monthly_fee NUMERIC NOT NULL DEFAULT 0,
          activation_fee NUMERIC NOT NULL DEFAULT 0,
          started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          estimated_delivery TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          published_at TIMESTAMPTZ,
          progress_percent INTEGER NOT NULL DEFAULT 0,
          requests_remaining INTEGER NOT NULL DEFAULT 5,
          requests_total INTEGER NOT NULL DEFAULT 5,
          briefing JSONB,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS projects_user_id_idx ON public.projects(user_id);
        CREATE TABLE IF NOT EXISTS public.commercial_addons (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          code TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          description TEXT,
          amount_cents INTEGER NOT NULL DEFAULT 0,
          billing_cycle TEXT NOT NULL DEFAULT 'one_time',
          service_slug TEXT,
          active BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      for (const sqlFile of ['commercial-catalog.sql', 'bootstrap-runtime.sql', 'local-support.sql']) {
        await client.query(fs.readFileSync(path.join(databaseDir, sqlFile), 'utf8'));
      }
      console.log('[Migrate] Bootstrap do schema base concluído.');
    }

    // Fetch existing executed migrations
    const res = await client.query('SELECT version, checksum FROM public.schema_migrations ORDER BY version ASC');
    const executedMap = new Map();
    for (const row of res.rows) {
      executedMap.set(row.version, row.checksum);
    }

    const migrationsDir = path.resolve(__dirname, '../database/migrations');
    if (!fs.existsSync(migrationsDir)) {
      console.log('[Migrate] Diretório database/migrations não encontrado.');
      return;
    }

    const files = fs.readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    console.log(`[Migrate] Encontrados ${files.length} arquivos de migração.`);

    for (const file of files) {
      const version = file;
      const filePath = path.join(migrationsDir, file);
      const sqlContent = fs.readFileSync(filePath, 'utf8');
      const checksum = crypto.createHash('sha256').update(sqlContent).digest('hex');

      if (executedMap.has(version)) {
        const prevChecksum = executedMap.get(version);
        if (prevChecksum !== checksum) {
          throw new Error(`[Migrate ERROR] Checksum divergente na migração já executada "${version}". Esperado: ${prevChecksum}, Atual: ${checksum}`);
        }
        console.log(`[Migrate] ✔ Migration "${version}" já executada (checksum verificado).`);
      } else {
        console.log(`[Migrate] ⚙ Executando nova migração "${version}"...`);
        await client.query('BEGIN');
        try {
          await client.query(sqlContent);
          await client.query(
            'INSERT INTO public.schema_migrations (version, checksum, executed_at) VALUES ($1, $2, NOW())',
            [version, checksum]
          );
          await client.query('COMMIT');
          console.log(`[Migrate] ✅ Migration "${version}" executada com sucesso!`);
        } catch (err) {
          await client.query('ROLLBACK');
          throw new Error(`[Migrate ERROR] Falha ao executar migração "${version}": ${err.message}`);
        }
      }
    }

    console.log('[Migrate] ✨ Todas as migrações foram verificadas/executadas com sucesso!');
  } finally {
    try {
      await client.query('SELECT pg_advisory_unlock($1)', [LOCK_ID]);
    } catch {
      // Ignore unlock failure on exit
    }
    await client.end();
  }
}

runMigrations().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
