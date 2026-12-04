import type { NextFunction, Request, Response } from 'express';
import type { Role } from '@prisma/client';
import { forbidden, unauthorized } from '../lib/errors';

// Use after `authenticate`. Example: router.get('/x', authenticate, requireRole('REVIEWER'), handler)
export function requireRole(...allowed: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) throw unauthorized();
    if (!allowed.includes(req.auth.role)) {
      throw forbidden(`This action requires one of these roles: ${allowed.join(', ')}`);
    }
    next();
  };
}
