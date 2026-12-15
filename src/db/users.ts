import { eq } from 'drizzle-orm';
import { db, isDatabaseAvailable } from './index.ts';
import { memoryStore } from './memoryStore.ts';
import { users } from './schema.ts';

export const LOCAL_WORKSPACE_UID = 'local-workspace-user';

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null,
  photoUrl?: string | null
) {
  if (!(await isDatabaseAvailable())) {
    return memoryStore.getOrCreateUser(uid, email, displayName, photoUrl);
  }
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
  } catch {
    return memoryStore.getOrCreateUser(uid, email, displayName, photoUrl);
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
  if (!(await isDatabaseAvailable())) {
    return memoryStore.findUserByUid(uid);
  }
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] ?? null;
  } catch {
    return memoryStore.findUserByUid(uid);
  }
}
