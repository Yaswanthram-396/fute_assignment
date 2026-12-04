import { Router } from 'express';
import * as controller from '../controllers/notification.controller';
import { authenticate } from '../middleware/authenticate';

// Any signed-in user may read and mark their OWN notifications. There is no role
// check because ownership (user + organisation from the session) is the rule.
export const notificationRouter = Router();
notificationRouter.use(authenticate);
notificationRouter.get('/', controller.list);
// Declared before '/:id/read' so "read-all" is never taken for an id.
notificationRouter.patch('/read-all', controller.markAllRead);
notificationRouter.patch('/:id/read', controller.markRead);
