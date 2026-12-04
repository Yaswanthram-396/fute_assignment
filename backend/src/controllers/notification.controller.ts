import type { Request, Response } from 'express';
import { parseId } from '../lib/ids';
import * as notifications from '../services/notification.service';

export async function list(req: Request, res: Response) {
  res.json({ data: await notifications.listNotifications(req.auth!, req.query) });
}

export async function markRead(req: Request, res: Response) {
  const id = parseId(req.params.id, 'Notification');
  res.json({ data: await notifications.markRead(req.auth!, id) });
}

export async function markAllRead(req: Request, res: Response) {
  res.json({ data: await notifications.markAllRead(req.auth!) });
}
