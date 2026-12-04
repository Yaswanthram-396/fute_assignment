import { Router } from 'express';
import * as documentController from '../controllers/document.controller';
import { authenticate } from '../middleware/authenticate';
import { requireRole } from '../middleware/authorize';

export const documentRouter = Router();
documentRouter.use(authenticate);
documentRouter.get('/:id', requireRole('DESIGNER', 'REVIEWER'), documentController.get);
// Designers only; the service refuses versions that a comparison has used.
documentRouter.delete('/:id', requireRole('DESIGNER'), documentController.remove);
