import { Router, type Request, type Response } from 'express';
import type { Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { authenticate } from '../middleware/authenticate';
import { requireRole } from '../middleware/authorize';
import { designerActivity } from '../services/dashboard.service';

// One endpoint per role. They prove role-based access end to end (the "Access
// check" calls all three) and the Designer one also returns real activity data.
// The organisation always comes from req.auth, never from the request.
function dashboardHandler(role: Role, description: string, extra?: (organisationId: string) => Promise<object>) {
  return async (req: Request, res: Response) => {
    const { organisationId, userId } = req.auth!;
    const [organisation, user, activity] = await Promise.all([
      prisma.organisation.findUniqueOrThrow({
        where: { id: organisationId },
        select: { id: true, name: true, slug: true },
      }),
      prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } }),
      extra ? extra(organisationId) : Promise.resolve(undefined),
    ]);
    res.json({ data: { role, description, organisation, greeting: `Welcome, ${user.name}`, ...(activity && { activity }) } });
  };
}

export const dashboardRouter = Router();
dashboardRouter.use(authenticate);

dashboardRouter.get(
  '/designer',
  requireRole('DESIGNER'),
  dashboardHandler('DESIGNER', 'Upload document versions and start comparisons.', designerActivity),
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
