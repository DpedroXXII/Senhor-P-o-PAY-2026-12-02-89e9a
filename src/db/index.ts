import fs from 'fs';
import path from 'path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzleNodePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite, type PgliteDatabase } from 'drizzle-orm/pglite';
import { Pool } from 'pg';
import * as schema from './schema.ts';

export type AppDrizzleDb = NodePgDatabase<typeof schema> | PgliteDatabase<typeof schema>;

declare global {
  var _postgresPool: Pool | undefined;
  var _pgliteClient: PGlite | undefined;
  var _drizzleDb: AppDrizzleDb | undefined;
}

const rawDatabaseUrl = process.env.DATABASE_URL?.trim() || '';
const rawSqlHost = process.env.SQL_HOST?.trim() || '';
const hasRemotePostgresConfig = Boolean(rawSqlHost || rawDatabaseUrl);

export function isUsingLocalPglite(): boolean {
  return !hasRemotePostgresConfig;
}

export function getDatabaseProviderInfo(): {
  provider: 'supabase_postgres' | 'postgres' | 'local_pglite';
  sslEnabled: boolean;
} {
  if (!hasRemotePostgresConfig) {
    return { provider: 'local_pglite', sslEnabled: false };
  }
  const target = (rawDatabaseUrl || rawSqlHost).toLowerCase();
  const isSupabase = target.includes('supabase.co') || target.includes('supabase.com');
  const sslDisabled =
    target.includes('sslmode=disable') ||
    target.includes('localhost') ||
    target.includes('127.0.0.1');
  return {
    provider: isSupabase ? 'supabase_postgres' : 'postgres',
    sslEnabled: !sslDisabled,
  };
}

function resolvePoolSslConfig(connectionStringOrHost: string) {
  const lower = connectionStringOrHost.toLowerCase();
  if (
    lower.includes('sslmode=disable') ||
    lower.includes('localhost') ||
    lower.includes('127.0.0.1')
  ) {
    return undefined;
  }
  return { rejectUnauthorized: false };
}

function getOrCreatePostgresPool(): Pool {
  if (!global._postgresPool) {
    if (rawDatabaseUrl) {
      global._postgresPool = new Pool({
        connectionString: rawDatabaseUrl,
        max: 10,
        connectionTimeoutMillis: 15000,
        idleTimeoutMillis: 30000,
        allowExitOnIdle: true,
        ssl: resolvePoolSslConfig(rawDatabaseUrl),
      });
    } else {
      global._postgresPool = new Pool({
        host: rawSqlHost,
        port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
        user: process.env.SQL_USER,
        password: process.env.SQL_PASSWORD,
        database: process.env.SQL_DB_NAME,
        max: 10,
        connectionTimeoutMillis: 15000,
        idleTimeoutMillis: 30000,
        allowExitOnIdle: true,
        ssl: resolvePoolSslConfig(rawSqlHost),
      });
    }

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
}

function getOrCreatePgliteClient(): PGlite {
  if (!global._pgliteClient) {
    const dataDir =
      process.env.PGLITE_DATA_DIR?.trim() ||
      path.resolve(process.cwd(), 'data', 'pglite');

    if (dataDir !== 'memory://' && !dataDir.startsWith('idb://')) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    global._pgliteClient =
      dataDir === 'memory://' ? new PGlite() : new PGlite(dataDir);
  }
  return global._pgliteClient;
}

export async function executeRawSqlStatement(sqlText: string): Promise<void> {
  if (hasRemotePostgresConfig) {
    const pool = getOrCreatePostgresPool();
    await pool.query(sqlText);
  } else {
    const client = getOrCreatePgliteClient();
    await client.exec(sqlText);
  }
}

export async function testDatabaseConnection(): Promise<{
  ok: boolean;
  provider: 'supabase_postgres' | 'postgres' | 'local_pglite';
  sslEnabled: boolean;
  error?: string;
}> {
  const info = getDatabaseProviderInfo();
  try {
    await executeRawSqlStatement('SELECT 1;');
    return {
      ok: true,
      ...info,
    };
  } catch (error) {
    return {
      ok: false,
      ...info,
      error: error instanceof Error ? error.message : 'Database connection check failed.',
    };
  }
}

export function getDb(): NodePgDatabase<typeof schema> {
  if (!global._drizzleDb) {
    if (hasRemotePostgresConfig) {
      global._drizzleDb = drizzleNodePg(getOrCreatePostgresPool(), { schema });
    } else {
      global._drizzleDb = drizzlePglite(getOrCreatePgliteClient(), { schema });
    }
  }
  // Both NodePgDatabase and PgliteDatabase share the exact PgDatabase query API
  return global._drizzleDb as NodePgDatabase<typeof schema>;
}

export const db = getDb();
