import { prisma } from '../lib/prisma';

// Real activity for the Designer overview. Every query starts from the
// organisation in the session; nothing here is placeholder data.
export async function designerActivity(organisationId: string) {
  const [projectCount, recentDocuments, attention, grouped] = await Promise.all([
    prisma.project.count({ where: { organisationId } }),
    prisma.document.findMany({
      where: { organisationId },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        id: true,
        projectId: true,
        versionNumber: true,
        fileName: true,
        fileType: true,
        createdAt: true,
        project: { select: { name: true } },
        uploadedBy: { select: { name: true } },
      },
    }),
    // Comparisons that are still running or that failed and can be retried.
    prisma.comparison.findMany({
      where: { organisationId, status: { in: ['PROCESSING', 'FAILED'] } },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        id: true,
        projectId: true,
        status: true,
        errorMessage: true,
        createdAt: true,
        project: { select: { name: true } },
        oldDocument: { select: { versionNumber: true } },
        newDocument: { select: { versionNumber: true } },
      },
    }),
    prisma.change.groupBy({ by: ['status'], where: { organisationId }, _count: { _all: true } }),
  ]);

  const changeCounts = { PENDING: 0, APPROVED: 0, REJECTED: 0 };
  for (const g of grouped) changeCounts[g.status] = g._count._all;

  return {
    projectCount,
    changeCounts,
    recentDocuments: recentDocuments.map(({ project, uploadedBy, ...d }) => ({ ...d, projectName: project.name, uploadedBy: uploadedBy.name })),
    attention: attention.map(({ project, oldDocument, newDocument, ...c }) => ({
      ...c,
      projectName: project.name,
      oldVersion: oldDocument.versionNumber,
      newVersion: newDocument.versionNumber,
    })),
  };
}
