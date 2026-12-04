import type { NextFunction, Request, Response } from 'express';
import type { Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { unauthorized } from '../lib/errors';
import { verifyAccessToken } from '../lib/tokens';

export interface AuthContext {
  userId: string;
  organisationId: string;
  role: Role;
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthContext;
  }
}

// Verifies the access token, then re-reads the user from the database so that
// the role and organisation always come from the server, never from the token
// alone. A deactivated user or a changed role takes effect immediately instead
// of lingering until the token expires. All later tenant-scoped queries must
// use req.auth.organisationId.
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw unauthorized();

  let userId: string;
  try {
    userId = verifyAccessToken(header.slice(7)).sub;
  } catch {
    throw unauthorized('Invalid or expired access token');
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, organisationId: true, role: true, isActive: true },
  });
  if (!user || !user.isActive) throw unauthorized('Account not found or disabled');

  req.auth = { userId: user.id, organisationId: user.organisationId, role: user.role };
  next();
}
