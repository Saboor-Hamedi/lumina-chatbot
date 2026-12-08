import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getLocalWorkspaceUser, getOrCreateUser } from '../db/users.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: {
    id: number;
    uid: string;
    email: string;
    displayName: string | null;
    photoUrl: string | null;
  };
}

/**
 * Supports optional login: if a Bearer Firebase ID token is supplied, verifies it
 * and isolates data to that authenticated user. If omitted, resolves to the local
 * researcher workspace profile so the app works seamlessly offline/without login.
 */
export const optionalAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      try {
        const decodedToken = await adminAuth.verifyIdToken(token);
        req.user = decodedToken;
        req.dbUser = await getOrCreateUser(
          decodedToken.uid,
          decodedToken.email || `${decodedToken.uid}@lumina.research`,
          decodedToken.name ?? null,
          decodedToken.picture ?? null
        );
        return next();
      } catch (error) {
        console.error('Error verifying Firebase ID token:', error);
        return res.status(401).json({ error: 'Unauthorized: Invalid session token' });
      }
    }
  }

  try {
    req.dbUser = await getLocalWorkspaceUser();
    return next();
  } catch (error) {
    console.error('Failed to resolve workspace profile:', error);
    return res.status(503).json({ error: 'Workspace database is temporarily unavailable.' });
  }
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Sign in required' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;
    req.dbUser = await getOrCreateUser(
      decodedToken.uid,
      decodedToken.email || `${decodedToken.uid}@lumina.research`,
      decodedToken.name ?? null,
      decodedToken.picture ?? null
    );
    return next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};
