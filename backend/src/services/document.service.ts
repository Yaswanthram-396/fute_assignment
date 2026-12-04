import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { AppError, notFound } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { fileStorage } from '../storage/fileStorage';
import { parseUpload, type UploadedFile } from './documentParser';

// Metadata only (no extracted text, no storage key) for lists.
const listSelect = {
  id: true,
  projectId: true,
  versionNumber: true,
  fileName: true,
  fileType: true,
  sizeBytes: true,
  createdAt: true,
  uploadedBy: { select: { id: true, name: true } },
} as const;

const detailSelect = { ...listSelect, mimeType: true, content: true } as const;

async function assertProjectInOrg(organisationId: string, projectId: string) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, organisationId },
    select: { id: true },
  });
  if (!project) throw notFound('Project not found');
}

export async function listDocuments(organisationId: string, projectId: string) {
  await assertProjectInOrg(organisationId, projectId);
  return prisma.document.findMany({
    where: { projectId, organisationId },
    select: listSelect,
    orderBy: { versionNumber: 'desc' },
  });
}

export async function getDocument(organisationId: string, id: string) {
  const doc = await prisma.document.findFirst({
    where: { id, organisationId },
    select: detailSelect,
  });
  if (!doc) throw notFound('Document not found');
  return doc;
}

// Removes a version that was uploaded by mistake (wrong file, wrong order).
// A version that a comparison has used is part of the review record, so it is
// kept: removing it would orphan reviewed changes. A FAILED comparison produced
// nothing, so it is cleared along with the document and the pair can be re-uploaded.
export async function removeDocument(organisationId: string, id: string) {
  const doc = await prisma.document.findFirst({
    where: { id, organisationId },
    select: { id: true, storageKey: true, versionNumber: true },
  });
  if (!doc) throw notFound('Document not found');

  await prisma.$transaction(async (tx) => {
    const uses = { OR: [{ oldDocumentId: id }, { newDocumentId: id }], organisationId };
    const inUse = await tx.comparison.count({ where: { ...uses, status: { in: ['COMPLETED', 'PROCESSING'] } } });
    if (inUse > 0) {
      throw new AppError(
        409,
        'DOCUMENT_IN_USE',
        `Version ${doc.versionNumber} has been compared, so it is part of the review record and cannot be removed.`,
      );
    }
    await tx.comparison.deleteMany({ where: { ...uses, status: 'FAILED' } });
    await tx.document.delete({ where: { id } });
  });

  // Row first, file second: a leftover file is harmless, a row with no file is not.
  await fileStorage.remove(doc.storageKey).catch(() => undefined);
  return { id: doc.id };
}

export async function uploadDocument(
  auth: { organisationId: string; userId: string },
  projectId: string,
  file: UploadedFile,
) {
  await assertProjectInOrg(auth.organisationId, projectId);

  // 1. Validate and extract text. Nothing is written if this fails.
  const parsed = await parseUpload(file);

  // 2. Store the original bytes first, under a random server-chosen key.
  //    The key does not depend on the version number, so a retry is harmless.
  const storageKey = `${auth.organisationId}/${projectId}/${crypto.randomUUID()}`;
  await fileStorage.save(storageKey, file.buffer);

  try {
    // 3. Allocate the next version and insert, atomically.
    return await prisma.$transaction(async (tx) => {
      // Lock the project row so concurrent uploads to the same project queue
      // up here and each reads the latest version number. The unique
      // (projectId, versionNumber) constraint is the safety net behind this.
      await tx.$queryRaw`SELECT id FROM projects WHERE id = ${projectId} FOR UPDATE`;
      const last = await tx.document.aggregate({
        where: { projectId },
        _max: { versionNumber: true },
      });
      return tx.document.create({
        data: {
          organisationId: auth.organisationId,
          projectId,
          versionNumber: (last._max.versionNumber ?? 0) + 1,
          fileName: parsed.fileName,
          fileType: parsed.fileType,
          mimeType: parsed.mimeType,
          sizeBytes: file.buffer.length,
          checksum: crypto.createHash('sha256').update(file.buffer).digest('hex'),
          storageKey,
          content: parsed.text,
          uploadedById: auth.userId,
        },
        select: listSelect,
      });
    });
  } catch (err) {
    // The database write failed, so do not leave an orphaned file behind.
    await fileStorage.remove(storageKey).catch(() => undefined);
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError(409, 'VERSION_CONFLICT', 'Another upload happened at the same time, please retry');
    }
    throw err;
  }
}
