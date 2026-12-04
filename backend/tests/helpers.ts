import request from 'supertest';
import { createApp } from '../src/app';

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
export function makePdf(text: string): Buffer {
  const stream = text ? `BT /F1 12 Tf 20 100 Td (${text.replace(/[()\\]/g, '\\$&')}) Tj ET` : '';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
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
