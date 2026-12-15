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
 * Truly database-optional middleware: resolves the local workspace user when
 * PostgreSQL is connected, or sets `req.dbUser = undefined` so features like
 * chat, web scraping, memory, and settings continue working without any DB.
 */
export const dbOptionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  try {
    req.dbUser = await getLocalWorkspaceUser();
  } catch {
    req.dbUser = undefined;
  }
  return next();
};

/**
 * Middleware for /api/db/* admin routes (loopback-only, no DB required).
 */
export const dbAdmin = async (_req: Request, _res: Response, next: NextFunction) => {
  next();
};
