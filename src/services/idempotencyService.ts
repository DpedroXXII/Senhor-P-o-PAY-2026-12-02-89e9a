import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { ensureSchemaReady } from '../db/ensureSchema.ts';
import { idempotencyKeys } from '../db/schema.ts';

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

function computeRequestHash(scope: string, body: unknown): string {
  const serialized = JSON.stringify({ scope, body: body ?? null });
  return crypto.createHash('sha256').update(serialized).digest('hex');
}

export interface IdempotencyExecutionResult<T extends Record<string, unknown>> {
  status: number;
  body: T;
  replayed?: boolean;
}

/**
 * Executa operação idempotente quando o cliente/PDV envia o header `Idempotency-Key`.
 * Garante resposta repetida em retries e bloqueia reutilização da mesma chave com payload diferente (409).
 */
export async function executeWithIdempotency<T extends Record<string, unknown>>(params: {
  rawKey?: string | string[];
  scope: string;
  body: unknown;
  handler: () => Promise<{ status: number; body: T }>;
}): Promise<IdempotencyExecutionResult<T>> {
  const keyHeader = Array.isArray(params.rawKey) ? params.rawKey[0] : params.rawKey;
  const trimmedKey = typeof keyHeader === 'string' ? keyHeader.trim() : '';

  if (!trimmedKey) {
    return params.handler();
  }

  await ensureSchemaReady();
  const compositeKey = `${params.scope}:${trimmedKey}`;
  const requestHash = computeRequestHash(params.scope, params.body);
  const now = new Date();

  const existing = await db
    .select()
    .from(idempotencyKeys)
    .where(eq(idempotencyKeys.idempotencyKey, compositeKey))
    .limit(1);

  if (existing.length > 0) {
    const row = existing[0];
    if (new Date(row.expiresAtIso).getTime() > now.getTime()) {
      if (row.requestHash !== requestHash) {
        return {
          status: 409,
          body: {
            error: 'Idempotency-Key já utilizada com parâmetros diferentes.',
          } as unknown as T,
        };
      }
      return {
        status: row.responseStatus,
        body: row.responseBodyJson as T,
        replayed: true,
      };
    }
    await db
      .delete(idempotencyKeys)
      .where(eq(idempotencyKeys.idempotencyKey, compositeKey));
  }

  const freshResult = await params.handler();

  // Persist successful or deterministic client-error responses (skip transient 5xx)
  if (freshResult.status < 500) {
    const expiresAtIso = new Date(now.getTime() + IDEMPOTENCY_TTL_MS).toISOString();
    await db
      .insert(idempotencyKeys)
      .values({
        idempotencyKey: compositeKey,
        scope: params.scope,
        requestHash,
        responseStatus: freshResult.status,
        responseBodyJson: freshResult.body,
        expiresAtIso,
        createdAtIso: now.toISOString(),
      })
      .onConflictDoNothing();
  }

  return freshResult;
}
