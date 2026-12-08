import type { Request, Response, NextFunction } from 'express';
import { getLocalWorkspaceUser } from '../db/users.ts';

export interface AuthRequest extends Request {
  user?: { uid: string };
  dbUser?: {
    id: number;
    uid: string;
    email: string;
    displayName: string | null;
    photoUrl: string | null;
  };
}

/**
 * Local-first desktop workspace middleware: resolves the single local
 * researcher profile in PostgreSQL with zero cloud auth dependency.
 */
export const optionalAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    req.dbUser = await getLocalWorkspaceUser();
    return next();
  } catch {
    return res.status(503).json({ error: 'Workspace database is temporarily unavailable.' });
  }
};

/**
 * Middleware for /api/db/* admin routes (loopback-only, no DB required).
 */
export const dbAdmin = async (_req: Request, _res: Response, next: NextFunction) => {
  next();
};
