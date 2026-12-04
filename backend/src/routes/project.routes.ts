import { Router } from 'express';
import * as projectController from '../controllers/project.controller';
import * as documentController from '../controllers/document.controller';
import * as comparisonController from '../controllers/comparison.controller';
import { authenticate } from '../middleware/authenticate';
import { requireRole } from '../middleware/authorize';
import { uploadSingleFile } from '../middleware/upload';

export const projectRouter = Router();
projectRouter.use(authenticate);

// Projects: every role in the organisation can read; only Designers create.
projectRouter.get('/', projectController.list);
projectRouter.post('/', requireRole('DESIGNER'), projectController.create);
projectRouter.get('/:id', projectController.get);

// Documents: Designers upload; Designers and Reviewers can read.
// Marketing sees approved changes later, not raw document versions.
projectRouter.post('/:id/documents', requireRole('DESIGNER'), uploadSingleFile, documentController.upload);
projectRouter.get('/:id/documents', requireRole('DESIGNER', 'REVIEWER'), documentController.listForProject);

// Comparisons: Designers start them; Designers and Reviewers can read the results.
projectRouter.post('/:id/compare', requireRole('DESIGNER'), comparisonController.create);
projectRouter.get('/:id/comparisons', requireRole('DESIGNER', 'REVIEWER'), comparisonController.listForProject);
