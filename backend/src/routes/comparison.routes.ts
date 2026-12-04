import { Router } from 'express';
import * as controller from '../controllers/comparison.controller';
import { authenticate } from '../middleware/authenticate';
import { requireRole } from '../middleware/authorize';

export const comparisonRouter = Router();
comparisonRouter.use(authenticate);
comparisonRouter.get('/:id', requireRole('DESIGNER', 'REVIEWER'), controller.get);
comparisonRouter.post('/:id/retry', requireRole('DESIGNER'), controller.retry);
