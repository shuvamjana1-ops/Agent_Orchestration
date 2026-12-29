import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      code: 'unauthorized',
      message: 'Please sign in with Google to access your workspace.',
    });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({
      code: 'unauthorized',
      message: 'Missing sign-in token. Please sign in again.',
    });
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
    return;
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code ?? '')
        : '';
    const isExpired = code.includes('expired') || code.includes('revoked');
    res.status(401).json({
      code: isExpired ? 'session_expired' : 'unauthorized',
      message: isExpired
        ? 'Your session has expired. Please sign in again to continue.'
        : 'Unable to verify your sign-in session. Please sign in again.',
    });
    return;
  }
};
