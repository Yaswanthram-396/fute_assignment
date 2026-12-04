import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { AiError, type AnalysisRequest, type ChangeAnalyzer } from '../src/services/ai/types';
import { fileStorage } from '../src/storage/fileStorage';

export const app = createApp();
export const PASSWORD = process.env.SEED_PASSWORD ?? 'Password123!';

export const accounts = {
  alphaDesigner: { email: 'designer@alpha.test', role: 'DESIGNER', org: 'alpha' },
  alphaReviewer: { email: 'reviewer@alpha.test', role: 'REVIEWER', org: 'alpha' },
  alphaMarketing: { email: 'marketing@alpha.test', role: 'MARKETING', org: 'alpha' },
  betaReviewer: { email: 'reviewer@beta.test', role: 'REVIEWER', org: 'beta' },
} as const;

export async function loginAs(email: string, password = PASSWORD) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status}`);
  return res.body.data.accessToken as string;
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

// Builds a tiny but valid one-page PDF. Pass an empty string for a PDF with no
// text at all (what a scanned, image-only PDF looks like to a text extractor).
// Each "\n" starts a new line; `wrapAt` word-wraps long lines at that many
// characters, like a real document does (PDF readers drop text past the page edge).
export function makePdf(text: string, wrapAt = 0): Buffer {
  const wrap = (line: string) => {
    if (!wrapAt) return [line];
    const out: string[] = [];
    let cur = '';
    for (const word of line.split(' ')) {
      if (cur && (cur + ' ' + word).length > wrapAt) {
        out.push(cur);
        cur = word;
      } else {
        cur = cur ? `${cur} ${word}` : word;
      }
    }
    return [...out, cur];
  };
  const esc = (t: string) => t.replace(/[()\\]/g, '\\$&');
  const lines = text ? text.split('\n').flatMap(wrap) : [];
  const stream = lines.length
    ? `BT /F1 12 Tf 14 TL 20 360 Td ${lines.map((l) => `(${esc(l)}) Tj T*`).join(' ')} ET`
    : '';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 400] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((obj, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xrefAt = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) body += `${String(o).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

// ---------------------------------------------------------------------------
// Shared helpers for the comparison tests
// ---------------------------------------------------------------------------

// Creates (or reactivates) a throwaway user, e.g. a Beta designer. Delete it in afterAll.
export async function ensureUser(email: string, role: 'DESIGNER' | 'REVIEWER' | 'MARKETING', orgSlug: string) {
  const org = await prisma.organisation.findUniqueOrThrow({ where: { slug: orgSlug } });
  await prisma.user.upsert({
    where: { email },
    update: { isActive: true },
    create: { email, name: `Temp ${role}`, role, organisationId: org.id, passwordHash: await bcrypt.hash(PASSWORD, 4) },
  });
}

export async function createProject(token: string, name: string): Promise<string> {
  const res = await request(app).post('/api/projects').set(bearer(token)).send({ name });
  if (res.status !== 201) throw new Error(`createProject failed: ${res.status}`);
  return res.body.data.id as string;
}

export async function uploadText(token: string, projectId: string, fileName: string, text: string): Promise<string> {
  const res = await request(app)
    .post(`/api/projects/${projectId}/documents`)
    .set(bearer(token))
    .attach('file', Buffer.from(text), { filename: fileName, contentType: 'text/plain' });
  if (res.status !== 201) throw new Error(`upload failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.id as string;
}

// Removes projects created by a test, with everything hanging off them, in FK order.
export async function deleteProjects(projectIds: string[]) {
  const docs = await prisma.document.findMany({ where: { projectId: { in: projectIds } }, select: { storageKey: true } });
  for (const d of docs) await fileStorage.remove(d.storageKey);
  await prisma.notification.deleteMany({ where: { change: { comparison: { projectId: { in: projectIds } } } } });
  await prisma.approval.deleteMany({ where: { change: { comparison: { projectId: { in: projectIds } } } } });
  await prisma.change.deleteMany({ where: { comparison: { projectId: { in: projectIds } } } });
  await prisma.comparison.deleteMany({ where: { projectId: { in: projectIds } } });
  await prisma.document.deleteMany({ where: { projectId: { in: projectIds } } });
  await prisma.project.deleteMany({ where: { id: { in: projectIds } } });
}

// The exact assessment documents, in the paragraph form the brief prints them.
export const CEDAR_V1 =
  'Project: Cedar Heights (fictional). Entrance facade: limestone. Clubhouse area: 1,200 sqm. Sales gallery opening: 15 March 2027. Apartment mix: 2 and 3 BHK.';
export const CEDAR_V2 =
  'Project: Cedar Heights (fictional). Entrance facade: terracotta. Clubhouse area: 1,350 sqm. Sales gallery opening: 22 March 2027. Apartment mix: 2 and 3 BHK.';

// A stand-in for OpenAI. Records every call and returns analyses for whatever
// changes it is given, mapping fields to departments like a sensible model would.
export class FakeAnalyzer implements ChangeAnalyzer {
  calls: AnalysisRequest[] = [];
  delayMs = 0;
  behaviour: 'ok' | 'timeout' | 'malformed' | 'invented' | 'sneaky-values' = 'ok';

  async analyze(req: AnalysisRequest) {
    this.calls.push(req);
    if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
    if (this.behaviour === 'timeout') throw new AiError('AI_TIMEOUT', 'The AI service took too long to respond. Your documents are safe, please retry.');
    if (this.behaviour === 'malformed') return { raw: { analyses: [{ fieldKey: req.changes[0].fieldKey, affectedDepartment: 'MARKETING' }] }, model: 'fake' };

    const analyses = req.changes.map((c) => ({
      fieldKey: c.fieldKey,
      affectedDepartment: c.fieldKey.includes('gallery') ? 'SALES' : 'MARKETING',
      businessImpact: `${c.fieldName} changed, which may affect customer-facing material.`,
      suggestedAction: `Review materials that mention the ${c.fieldName.toLowerCase()}.`,
      impactInferred: true,
      confidence: 'MEDIUM',
      uncertaintyNote: 'The impact is inferred from the change, not stated in the brief.',
      ...(this.behaviour === 'sneaky-values' ? { oldValue: 'granite', newValue: 'glass' } : {}),
    }));
    if (this.behaviour === 'invented') {
      analyses.push({ ...analyses[0], fieldKey: 'roof-colour' });
    }
    return { raw: { analyses }, model: 'fake-model', promptTokens: 100, completionTokens: 60 };
  }
}

export async function uploadPdf(token: string, projectId: string, fileName: string, pdf: Buffer): Promise<string> {
  const res = await request(app)
    .post(`/api/projects/${projectId}/documents`)
    .set(bearer(token))
    .attach('file', pdf, { filename: fileName, contentType: 'application/pdf' });
  if (res.status !== 201) throw new Error(`pdf upload failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.id as string;
}
