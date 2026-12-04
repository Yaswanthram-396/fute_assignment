import type { Request, Response } from 'express';
import { badRequest } from '../lib/errors';
import { parseId } from '../lib/ids';
import * as documents from '../services/document.service';

export async function upload(req: Request, res: Response) {
  const projectId = parseId(req.params.id, 'Project');
  if (!req.file) throw badRequest('MISSING_FILE', 'No file was uploaded. Send a .txt or .pdf in the "file" field.');
  const doc = await documents.uploadDocument(req.auth!, projectId, req.file);
  res.status(201).json({ data: doc });
}

export async function listForProject(req: Request, res: Response) {
  const projectId = parseId(req.params.id, 'Project');
  res.json({ data: await documents.listDocuments(req.auth!.organisationId, projectId) });
}

export async function get(req: Request, res: Response) {
  const id = parseId(req.params.id, 'Document');
  res.json({ data: await documents.getDocument(req.auth!.organisationId, id) });
}

export async function remove(req: Request, res: Response) {
  const id = parseId(req.params.id, 'Document');
  res.json({ data: await documents.removeDocument(req.auth!.organisationId, id) });
}
