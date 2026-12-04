import { Router, type Request, type Response } from 'express';
import type { Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { authenticate } from '../middleware/authenticate';
import { requireRole } from '../middleware/authorize';

// Placeholder dashboard endpoints. They exist to prove role-based access works
// end to end; later phases replace the payload with real projects/changes.
// Note the organisation always comes from req.auth, never from the request.
function dashboardHandler(role: Role, description: string) {
  return async (req: Request, res: Response) => {
    const { organisationId, userId } = req.auth!;
    const [organisation, user] = await Promise.all([
      prisma.organisation.findUniqueOrThrow({
        where: { id: organisationId },
        select: { id: true, name: true, slug: true },
      }),
      prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } }),
    ]);
    res.json({ data: { role, description, organisation, greeting: `Welcome, ${user.name}` } });
  };
}

export const dashboardRouter = Router();
dashboardRouter.use(authenticate);

dashboardRouter.get(
  '/designer',
  requireRole('DESIGNER'),
  dashboardHandler('DESIGNER', 'Upload document versions and start comparisons.'),
);
dashboardRouter.get(
  '/reviewer',
  requireRole('REVIEWER'),
  dashboardHandler('REVIEWER', 'Approve or reject proposed changes.'),
);
dashboardRouter.get(
  '/marketing',
  requireRole('MARKETING'),
  dashboardHandler('MARKETING', 'View approved changes and notifications.'),
);
