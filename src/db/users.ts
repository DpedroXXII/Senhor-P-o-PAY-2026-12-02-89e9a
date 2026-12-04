import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { ensureSchemaReady } from './ensureSchema.ts';
import { users } from './schema.ts';

const DEFAULT_ADMIN_EMAILS = ['pedro.gabrielbsb@gmail.com'];

function isConfiguredAdminEmail(normalizedEmail: string): boolean {
  const extra = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const all = new Set([...DEFAULT_ADMIN_EMAILS, ...extra]);
  return all.has(normalizedEmail);
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null
) {
  await ensureSchemaReady();
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const defaultRole = isConfiguredAdminEmail(normalizedEmail)
      ? 'admin'
      : 'cliente';

    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    if (existing.length > 0) {
      const resolvedRole = isConfiguredAdminEmail(normalizedEmail)
        ? 'admin'
        : existing[0].role;
      const result = await db
        .insert(users)
        .values({
          uid,
          email: normalizedEmail,
          displayName: displayName || existing[0].displayName || null,
          role: resolvedRole,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email: normalizedEmail,
            displayName: displayName || existing[0].displayName || null,
            role: resolvedRole,
            updatedAt: new Date(),
          },
        })
        .returning();
      return result[0];
    }

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        displayName: displayName || null,
        role: defaultRole,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: normalizedEmail,
          displayName: displayName || null,
          updatedAt: new Date(),
        },
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Failed to sync authenticated user.', { cause: error });
  }
}

export async function linkUserToAccount(uid: string, accountId: string) {
  await ensureSchemaReady();
  try {
    const updated = await db
      .update(users)
      .set({ accountId, updatedAt: new Date() })
      .where(eq(users.uid, uid))
      .returning();
    return updated[0] || null;
  } catch (error) {
    console.error('Database query failed in linkUserToAccount:', error);
    throw new Error('Failed to link user account.', { cause: error });
  }
}
