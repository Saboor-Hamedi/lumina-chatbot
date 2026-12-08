import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

export const LOCAL_WORKSPACE_UID = 'local-workspace-user';

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null,
  photoUrl?: string | null
) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName ?? null,
        photoUrl: photoUrl ?? null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          ...(displayName !== undefined ? { displayName } : {}),
          ...(photoUrl !== undefined ? { photoUrl } : {}),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    // Silent by design: before first-run migration there is no database,
    // which is a normal state (see Settings → Migration & Database).
    throw new Error('Unable to synchronize user profile.', { cause: error });
  }
}

export async function getLocalWorkspaceUser() {
  return getOrCreateUser(
    LOCAL_WORKSPACE_UID,
    'local@lumina.research',
    'Local Researcher',
    null
  );
}

export async function findUserByUid(uid: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    throw new Error('Unable to look up user profile.', { cause: error });
  }
}
