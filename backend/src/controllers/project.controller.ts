import type { Request, Response } from 'express';
import { parseId } from '../lib/ids';
import * as projects from '../services/project.service';

export async function list(req: Request, res: Response) {
  res.json({ data: await projects.listProjects(req.auth!.organisationId) });
}

export async function get(req: Request, res: Response) {
  const id = parseId(req.params.id, 'Project');
  res.json({ data: await projects.getProject(req.auth!.organisationId, id) });
}

export async function create(req: Request, res: Response) {
  // Only name/description are read from the body. Any organisationId the
  // client sends is ignored: the organisation comes from the access token.
  const input = projects.createProjectSchema.parse(req.body);
  const project = await projects.createProject(req.auth!.organisationId, input);
  res.status(201).json({ data: project });
}
