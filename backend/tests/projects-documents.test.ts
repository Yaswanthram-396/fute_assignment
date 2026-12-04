import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma';
import { fileStorage } from '../src/storage/fileStorage';
import { accounts, app, bearer, loginAs, makePdf, PASSWORD } from './helpers';

// Requires the migrated + seeded database (Cedar Heights in Alpha, Maple Court in Beta).
// The tests create their own scratch project so they never touch Cedar Heights' history.

const createdProjectIds: string[] = [];
const BETA_DESIGNER = 'tmp-designer@beta.test';

let alphaDesigner: string;
let alphaReviewer: string;
let alphaMarketing: string;
let betaReviewer: string;
let betaDesigner: string;
let cedarId: string;
let mapleId: string;
let scratchId: string;

async function upload(
  token: string,
  projectId: string,
  file: { name: string; type: string; data: Buffer | string },
) {
  return request(app)
    .post(`/api/projects/${projectId}/documents`)
    .set(bearer(token))
    .attach('file', Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data), {
      filename: file.name,
      contentType: file.type,
    });
}

const txt = (name: string, data: string) => ({ name, type: 'text/plain', data });

beforeAll(async () => {
  // A throwaway Beta designer, so we can test cross-organisation *uploads*.
  const beta = await prisma.organisation.findUniqueOrThrow({ where: { slug: 'beta' } });
  await prisma.user.upsert({
    where: { email: BETA_DESIGNER },
    update: { isActive: true },
    create: {
      email: BETA_DESIGNER,
      name: 'Temp Beta Designer',
      role: 'DESIGNER',
      organisationId: beta.id,
      passwordHash: await bcrypt.hash(PASSWORD, 4),
    },
  });

  [alphaDesigner, alphaReviewer, alphaMarketing, betaReviewer, betaDesigner] = await Promise.all([
    loginAs(accounts.alphaDesigner.email),
    loginAs(accounts.alphaReviewer.email),
    loginAs(accounts.alphaMarketing.email),
    loginAs(accounts.betaReviewer.email),
    loginAs(BETA_DESIGNER),
  ]);

  const [cedar, maple] = await Promise.all([
    prisma.project.findFirstOrThrow({ where: { name: 'Cedar Heights', organisation: { slug: 'alpha' } } }),
    prisma.project.findFirstOrThrow({ where: { name: 'Maple Court', organisation: { slug: 'beta' } } }),
  ]);
  cedarId = cedar.id;
  mapleId = maple.id;

  const created = await request(app)
    .post('/api/projects')
    .set(bearer(alphaDesigner))
    .send({ name: `Scratch ${Date.now()}` });
  scratchId = created.body.data.id;
  createdProjectIds.push(scratchId);
});

afterAll(async () => {
  const docs = await prisma.document.findMany({
    where: { projectId: { in: createdProjectIds } },
    select: { storageKey: true },
  });
  for (const d of docs) await fileStorage.remove(d.storageKey);
  await prisma.document.deleteMany({ where: { projectId: { in: createdProjectIds } } });
  await prisma.project.deleteMany({ where: { id: { in: createdProjectIds } } });
  await prisma.user.deleteMany({ where: { email: BETA_DESIGNER } });
  await prisma.$disconnect();
});

describe('projects and tenant isolation', () => {
  it('lets Alpha users list and open Alpha projects (every role)', async () => {
    for (const token of [alphaDesigner, alphaReviewer, alphaMarketing]) {
      const list = await request(app).get('/api/projects').set(bearer(token));
      expect(list.status).toBe(200);
      const names = list.body.data.map((p: { name: string }) => p.name);
      expect(names).toContain('Cedar Heights');
      expect(names).not.toContain('Maple Court');

      const detail = await request(app).get(`/api/projects/${cedarId}`).set(bearer(token));
      expect(detail.status).toBe(200);
      expect(detail.body.data.name).toBe('Cedar Heights');
    }
  });

  it('shows Beta users only Beta projects', async () => {
    const list = await request(app).get('/api/projects').set(bearer(betaReviewer));
    const names = list.body.data.map((p: { name: string }) => p.name);
    expect(names).toContain('Maple Court');
    expect(names).not.toContain('Cedar Heights');
  });

  it('denies a Beta user access to an Alpha project by direct ID (404, nothing leaked)', async () => {
    const res = await request(app).get(`/api/projects/${cedarId}`).set(bearer(betaReviewer));
    expect(res.status).toBe(404);
    expect(JSON.stringify(res.body)).not.toContain('Cedar');
    // Same answer as a project that does not exist at all.
    const missing = await request(app)
      .get('/api/projects/00000000-0000-4000-8000-000000000000')
      .set(bearer(betaReviewer));
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual(res.body);
  });

  it('requires authentication', async () => {
    expect((await request(app).get('/api/projects')).status).toBe(401);
    expect((await request(app).get(`/api/projects/${cedarId}`)).status).toBe(401);
  });

  it('answers 404 for malformed ids', async () => {
    const res = await request(app).get('/api/projects/not-a-uuid').set(bearer(alphaDesigner));
    expect(res.status).toBe(404);
  });

  it('only lets Designers create projects, and validates input', async () => {
    const asReviewer = await request(app).post('/api/projects').set(bearer(alphaReviewer)).send({ name: 'Nope' });
    expect(asReviewer.status).toBe(403);

    const tooShort = await request(app).post('/api/projects').set(bearer(alphaDesigner)).send({ name: 'x' });
    expect(tooShort.status).toBe(400);
    expect(tooShort.body.error.code).toBe('VALIDATION_ERROR');

    const dup = await request(app).post('/api/projects').set(bearer(alphaDesigner)).send({ name: 'Cedar Heights' });
    expect(dup.status).toBe(409);
  });

  it('ignores an organisationId supplied by the client when creating a project', async () => {
    const beta = await prisma.organisation.findUniqueOrThrow({ where: { slug: 'beta' } });
    const res = await request(app)
      .post('/api/projects')
      .set(bearer(alphaDesigner))
      .send({ name: `Spoof ${Date.now()}`, organisationId: beta.id });
    expect(res.status).toBe(201);
    createdProjectIds.push(res.body.data.id);

    const row = await prisma.project.findUniqueOrThrow({ where: { id: res.body.data.id } });
    expect(row.organisationId).not.toBe(beta.id);
    // And Beta cannot see it.
    const betaList = await request(app).get('/api/projects').set(bearer(betaReviewer));
    expect(betaList.body.data.map((p: { id: string }) => p.id)).not.toContain(res.body.data.id);
  });
});

describe('cross-organisation and role access to documents', () => {
  let alphaDocId: string;

  beforeAll(async () => {
    const res = await upload(alphaDesigner, scratchId, txt('secret.txt', 'Alpha confidential brief'));
    alphaDocId = res.body.data.id;
  });

  it('denies a Beta user the document history and a single document of an Alpha project', async () => {
    const history = await request(app).get(`/api/projects/${scratchId}/documents`).set(bearer(betaReviewer));
    expect(history.status).toBe(404);
    const doc = await request(app).get(`/api/documents/${alphaDocId}`).set(bearer(betaReviewer));
    expect(doc.status).toBe(404);
    expect(JSON.stringify(doc.body)).not.toContain('confidential');
  });

  it('denies a Beta designer uploading into an Alpha project', async () => {
    const res = await upload(betaDesigner, scratchId, txt('intruder.txt', 'hello'));
    expect(res.status).toBe(404);
    const count = await prisma.document.count({ where: { projectId: scratchId } });
    expect(count).toBe(1); // only the legitimate upload
  });

  it('lets Alpha reviewers read documents but not upload; Marketing gets neither', async () => {
    expect((await request(app).get(`/api/documents/${alphaDocId}`).set(bearer(alphaReviewer))).status).toBe(200);
    expect((await upload(alphaReviewer, scratchId, txt('x.txt', 'hello'))).status).toBe(403);
    expect((await request(app).get(`/api/projects/${scratchId}/documents`).set(bearer(alphaMarketing))).status).toBe(403);
    expect((await request(app).get(`/api/documents/${alphaDocId}`).set(bearer(alphaMarketing))).status).toBe(403);
    expect((await upload(alphaMarketing, scratchId, txt('x.txt', 'hello'))).status).toBe(403);
  });

  it('keeps Beta documents invisible to Alpha as well', async () => {
    const res = await upload(betaDesigner, mapleId, txt('maple.txt', 'Maple brief'));
    expect(res.status).toBe(201);
    const stolen = await request(app).get(`/api/documents/${res.body.data.id}`).set(bearer(alphaReviewer));
    expect(stolen.status).toBe(404);
    // clean up the Maple Court document we added
    const row = await prisma.document.findUniqueOrThrow({ where: { id: res.body.data.id } });
    await fileStorage.remove(row.storageKey);
    await prisma.document.delete({ where: { id: row.id } });
  });
});

describe('upload validation', () => {
  const before = () => prisma.document.count({ where: { projectId: scratchId } });

  async function expectRejected(res: request.Response, status: number, code: string, count: number) {
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
    expect(await before()).toBe(count); // nothing was stored
  }

  it('rejects unsupported file formats', async () => {
    const n = await before();
    await expectRejected(
      await upload(alphaDesigner, scratchId, { name: 'plan.docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', data: 'x' }),
      415, 'UNSUPPORTED_FILE_TYPE', n,
    );
    await expectRejected(
      await upload(alphaDesigner, scratchId, { name: 'run.exe', type: 'application/octet-stream', data: 'MZ' }),
      415, 'UNSUPPORTED_FILE_TYPE', n,
    );
    await expectRejected(
      await upload(alphaDesigner, scratchId, { name: 'noextension', type: 'text/plain', data: 'hello' }),
      415, 'UNSUPPORTED_FILE_TYPE', n,
    );
  });

  it('rejects a MIME type that contradicts the extension', async () => {
    const n = await before();
    await expectRejected(
      await upload(alphaDesigner, scratchId, { name: 'a.txt', type: 'application/pdf', data: 'hello' }),
      415, 'UNSUPPORTED_FILE_TYPE', n,
    );
  });

  it('rejects empty and whitespace-only documents', async () => {
    const n = await before();
    await expectRejected(await upload(alphaDesigner, scratchId, txt('empty.txt', '')), 422, 'EMPTY_FILE', n);
    await expectRejected(await upload(alphaDesigner, scratchId, txt('blank.txt', '  \n\t \n')), 422, 'EMPTY_DOCUMENT', n);
  });

  it('rejects fake PDFs and PDFs without extractable text', async () => {
    const n = await before();
    await expectRejected(
      await upload(alphaDesigner, scratchId, { name: 'fake.pdf', type: 'application/pdf', data: 'this is not a pdf' }),
      422, 'INVALID_PDF', n,
    );
    await expectRejected(
      await upload(alphaDesigner, scratchId, { name: 'scan.pdf', type: 'application/pdf', data: makePdf('') }),
      422, 'NO_EXTRACTABLE_TEXT', n,
    );
  });

  it('rejects binary and non-UTF-8 text files', async () => {
    const n = await before();
    await expectRejected(
      await upload(alphaDesigner, scratchId, { name: 'bin.txt', type: 'text/plain', data: Buffer.from([0x68, 0x00, 0x69]) }),
      422, 'INVALID_TEXT_FILE', n,
    );
    await expectRejected(
      await upload(alphaDesigner, scratchId, { name: 'latin.txt', type: 'text/plain', data: Buffer.from([0xff, 0xfe, 0xfd]) }),
      422, 'INVALID_TEXT_FILE', n,
    );
  });

  it('rejects files over the size limit and requests with no file', async () => {
    const n = await before();
    await expectRejected(
      await upload(alphaDesigner, scratchId, txt('huge.txt', 'a'.repeat(6 * 1024 * 1024))),
      413, 'FILE_TOO_LARGE', n,
    );
    const none = await request(app).post(`/api/projects/${scratchId}/documents`).set(bearer(alphaDesigner));
    await expectRejected(none, 400, 'MISSING_FILE', n);
  });

  it('returns 404 when uploading to a missing project', async () => {
    const res = await upload(alphaDesigner, '00000000-0000-4000-8000-000000000000', txt('a.txt', 'hello'));
    expect(res.status).toBe(404);
  });
});

describe('document versioning', () => {
  let projectId: string;
  let v1: { id: string };

  beforeAll(async () => {
    const created = await request(app)
      .post('/api/projects')
      .set(bearer(alphaDesigner))
      .send({ name: `Versions ${Date.now()}` });
    projectId = created.body.data.id;
    createdProjectIds.push(projectId);
  });

  it('numbers the first upload as version 1 and records uploader and timestamp', async () => {
    const res = await upload(alphaDesigner, projectId, txt('brief-v1.txt', 'Entrance facade: limestone.'));
    expect(res.status).toBe(201);
    expect(res.body.data.versionNumber).toBe(1);
    expect(res.body.data.uploadedBy.name).toBe('Alice Designer');
    expect(new Date(res.body.data.createdAt).getTime()).toBeGreaterThan(Date.now() - 60_000);
    expect(res.body.data.content).toBeUndefined(); // list shape: no text, no storage key
    expect(res.body.data.storageKey).toBeUndefined();
    v1 = res.body.data;
  });

  it('creates version 2 for a second upload without overwriting version 1', async () => {
    const res = await upload(alphaDesigner, projectId, txt('brief-v2.txt', 'Entrance facade: terracotta.'));
    expect(res.status).toBe(201);
    expect(res.body.data.versionNumber).toBe(2);
    expect(res.body.data.id).not.toBe(v1.id);

    const first = await request(app).get(`/api/documents/${v1.id}`).set(bearer(alphaReviewer));
    expect(first.body.data.versionNumber).toBe(1);
    expect(first.body.data.fileName).toBe('brief-v1.txt');
    expect(first.body.data.content).toBe('Entrance facade: limestone.');

    // The original bytes of version 1 are still in storage, unchanged.
    const row = await prisma.document.findUniqueOrThrow({ where: { id: v1.id } });
    expect((await fileStorage.read(row.storageKey)).toString()).toBe('Entrance facade: limestone.');
  });

  it('keeps the same file name usable for several versions', async () => {
    const res = await upload(alphaDesigner, projectId, txt('brief-v2.txt', 'Entrance facade: terracotta, revised.'));
    expect(res.body.data.versionNumber).toBe(3);
  });

  it('returns the history newest first with the right versions', async () => {
    const res = await request(app).get(`/api/projects/${projectId}/documents`).set(bearer(alphaReviewer));
    expect(res.status).toBe(200);
    expect(res.body.data.map((d: { versionNumber: number }) => d.versionNumber)).toEqual([3, 2, 1]);
    expect(res.body.data.map((d: { fileName: string }) => d.fileName)).toEqual(['brief-v2.txt', 'brief-v2.txt', 'brief-v1.txt']);
    for (const d of res.body.data) {
      expect(d.uploadedBy.name).toBe('Alice Designer');
      expect(d.content).toBeUndefined();
    }
  });

  it('extracts text from a text-based PDF and preserves the original file', async () => {
    const pdf = makePdf('Clubhouse area: 1,350 sqm');
    const res = await upload(alphaDesigner, projectId, { name: 'brief.pdf', type: 'application/pdf', data: pdf });
    expect(res.status).toBe(201);
    expect(res.body.data.fileType).toBe('PDF');
    const doc = await request(app).get(`/api/documents/${res.body.data.id}`).set(bearer(alphaDesigner));
    expect(doc.body.data.content).toContain('Clubhouse area: 1,350 sqm');
    const row = await prisma.document.findUniqueOrThrow({ where: { id: res.body.data.id } });
    expect((await fileStorage.read(row.storageKey)).equals(pdf)).toBe(true);
  });

  it('assigns unique, gap-free version numbers to simultaneous uploads', async () => {
    const fresh = await request(app).post('/api/projects').set(bearer(alphaDesigner)).send({ name: `Race ${Date.now()}` });
    const raceId = fresh.body.data.id as string;
    createdProjectIds.push(raceId);

    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) => upload(alphaDesigner, raceId, txt(`race-${i}.txt`, `content ${i}`))),
    );
    expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201, 201, 201]);
    const versions = results.map((r) => r.body.data.versionNumber as number).sort((a, b) => a - b);
    expect(versions).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('enforces the unique version constraint at the database level', async () => {
    const existing = await prisma.document.findUniqueOrThrow({ where: { id: v1.id } });
    const { id: _id, createdAt: _c, ...rest } = existing;
    await expect(
      prisma.document.create({ data: { ...rest, storageKey: `dup-${Date.now()}` } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('keeps document and project in the same organisation at the database level', async () => {
    const existing = await prisma.document.findUniqueOrThrow({ where: { id: v1.id } });
    const beta = await prisma.organisation.findUniqueOrThrow({ where: { slug: 'beta' } });
    const { id: _id, createdAt: _c, ...rest } = existing;
    await expect(
      prisma.document.create({
        data: { ...rest, organisationId: beta.id, versionNumber: 99, storageKey: `x-${Date.now()}` },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });
});
