import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { AppError, notFound } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { rollupStatus } from './reviewStatus';

export const createProjectSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  description: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .transform((v) => (v ? v : undefined)),
});

// organisationId is a parameter taken from req.auth, never from the request
// body, and it is part of every query's WHERE clause.
const projectSelect = {
  id: true,
  name: true,
  description: true,
  createdAt: true,
  _count: { select: { documents: true } },
  // Newest document = latest version. Its upload time is the project's "last updated".
  documents: { select: { versionNumber: true, createdAt: true }, orderBy: { versionNumber: 'desc' }, take: 1 },
  // The newest finished comparison decides the project's review status.
  comparisons: {
    where: { status: 'COMPLETED' },
    orderBy: { createdAt: 'desc' },
    take: 1,
    select: { changes: { select: { status: true } } },
  },
} as const;

type ProjectRow = Prisma.ProjectGetPayload<{ select: typeof projectSelect }>;

function toDto(p: ProjectRow) {
  const { _count, documents, comparisons, ...rest } = p;
  const latestChanges = comparisons[0]?.changes ?? [];
  return {
    ...rest,
    documentCount: _count.documents,
    latestVersion: documents[0]?.versionNumber ?? null,
    lastUpdated: documents[0]?.createdAt ?? p.createdAt,
    // PENDING / APPROVED / REJECTED for the latest comparison; null if the
    // project has not been compared yet or its last comparison found no changes.
    reviewStatus: latestChanges.length ? rollupStatus(latestChanges.map((c) => c.status)) : null,
  };
}

export async function listProjects(organisationId: string) {
  const rows = await prisma.project.findMany({
    where: { organisationId },
    select: projectSelect,
    orderBy: { name: 'asc' },
  });
  return rows.map(toDto);
}

// A project in another organisation is reported as "not found", the same as
// one that does not exist, so IDs cannot be probed across tenants.
export async function getProject(organisationId: string, id: string) {
  const row = await prisma.project.findFirst({
    where: { id, organisationId },
    select: projectSelect,
  });
  if (!row) throw notFound('Project not found');
  return toDto(row);
}

export async function createProject(
  organisationId: string,
  input: z.infer<typeof createProjectSchema>,
) {
  try {
    const row = await prisma.project.create({
      data: { organisationId, name: input.name, description: input.description },
      select: projectSelect,
    });
    return toDto(row);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError(409, 'PROJECT_EXISTS', 'A project with this name already exists');
    }
    throw err;
  }
}
