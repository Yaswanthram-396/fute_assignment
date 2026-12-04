import type { Request, Response } from 'express';
import { parseId } from '../lib/ids';
import * as comparisons from '../services/comparison.service';

// 201 when a new comparison was created, 200 when an existing one was returned
// or retried. A comparison whose AI step failed is still a valid resource: it is
// returned with status FAILED plus errorCode/errorMessage so the UI can offer a retry.
export async function create(req: Request, res: Response) {
  const projectId = parseId(req.params.id, 'Project');
  const { comparison, created } = await comparisons.requestComparison(req.auth!, projectId, req.body);
  res.status(created ? 201 : 200).json({ data: comparison });
}

export async function listForProject(req: Request, res: Response) {
  const projectId = parseId(req.params.id, 'Project');
  res.json({ data: await comparisons.listComparisons(req.auth!.organisationId, projectId) });
}

export async function get(req: Request, res: Response) {
  const id = parseId(req.params.id, 'Comparison');
  res.json({ data: await comparisons.getComparison(req.auth!.organisationId, id) });
}

export async function retry(req: Request, res: Response) {
  const id = parseId(req.params.id, 'Comparison');
  res.json({ data: await comparisons.retryComparison(req.auth!, id) });
}
