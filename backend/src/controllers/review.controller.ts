import type { Request, Response } from 'express';
import { parseId } from '../lib/ids';
import * as reviews from '../services/review.service';

export async function list(req: Request, res: Response) {
  res.json({ data: await reviews.listReviews(req.auth!.organisationId, req.query) });
}

export async function get(req: Request, res: Response) {
  const id = parseId(req.params.id, 'Change');
  res.json({ data: await reviews.getReview(req.auth!.organisationId, id) });
}

export async function history(req: Request, res: Response) {
  const id = parseId(req.params.id, 'Change');
  res.json({ data: await reviews.getHistory(req.auth!.organisationId, id) });
}

export async function decide(req: Request, res: Response) {
  const id = parseId(req.params.id, 'Change');
  res.json({ data: await reviews.decide(req.auth!, id, req.body) });
}

export async function approved(req: Request, res: Response) {
  res.json({ data: await reviews.listApproved(req.auth!.organisationId, req.query) });
}
