import { Router } from 'express';
import * as controller from '../controllers/review.controller';
import { authenticate } from '../middleware/authenticate';
import { requireRole } from '../middleware/authorize';

// /api/reviews: the reviewer's work queue. Reviewer only.
export const reviewRouter = Router();
reviewRouter.use(authenticate, requireRole('REVIEWER'));
reviewRouter.get('/', controller.list);
reviewRouter.get('/:id', controller.get);

// /api/changes: decisions, history and the approved feed.
export const changeRouter = Router();
changeRouter.use(authenticate);
// Any signed-in user of the organisation may read the approved feed. It is
// hard-wired to status = APPROVED in the service.
changeRouter.get('/approved', controller.approved);
changeRouter.get('/:id/history', requireRole('REVIEWER', 'DESIGNER'), controller.history);
// The one write. Only a Reviewer, checked here and again against the DB in the service.
changeRouter.patch('/:id/decision', requireRole('REVIEWER'), controller.decide);
