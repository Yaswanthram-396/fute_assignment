import path from 'node:path';
import { PDFParse } from 'pdf-parse';
import type { DocumentFileType } from '@prisma/client';
import { AppError, unprocessable } from '../lib/errors';

export interface UploadedFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface ParsedDocument {
  fileName: string;
  fileType: DocumentFileType;
  mimeType: string;
  text: string;
}

const ALLOWED = {
  '.txt': { type: 'TXT', mime: 'text/plain' },
  '.pdf': { type: 'PDF', mime: 'application/pdf' },
} as const;

const unsupported = (message: string) => new AppError(415, 'UNSUPPORTED_FILE_TYPE', message);

// Browsers send filenames as latin1-decoded bytes; restore UTF-8, drop any
// path parts and control characters, and cap the length.
function cleanFileName(raw: string): string {
  const utf8 = Buffer.from(raw, 'latin1').toString('utf8');
  const base = path.basename(utf8.replace(/\\/g, '/'));
  // eslint-disable-next-line no-control-regex
  return base.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 200);
}

// Validates the upload and extracts its text. Nothing is trusted from the
// client: extension, MIME type and the file's real contents must all agree.
export async function parseUpload(file: UploadedFile): Promise<ParsedDocument> {
  const fileName = cleanFileName(file.originalname);
  const ext = path.extname(fileName).toLowerCase() as keyof typeof ALLOWED;
  const rule = ALLOWED[ext];
  if (!fileName || !rule) {
    throw unsupported('Unsupported file format. Upload a .txt or a text-based .pdf file.');
  }
  if (file.mimetype.split(';')[0].trim().toLowerCase() !== rule.mime) {
    throw unsupported(`File type does not match its extension (expected ${rule.mime}).`);
  }
  if (file.size === 0 || file.buffer.length === 0) {
    throw unprocessable('EMPTY_FILE', 'The uploaded file is empty.');
  }

  const text = rule.type === 'TXT' ? parseTxt(file.buffer) : await parsePdf(file.buffer);
  if (text.trim().length === 0) {
    throw unprocessable(
      rule.type === 'PDF' ? 'NO_EXTRACTABLE_TEXT' : 'EMPTY_DOCUMENT',
      rule.type === 'PDF'
        ? 'No text could be extracted from this PDF. Scanned or image-only PDFs are not supported.'
        : 'The document contains no text.',
    );
  }

  return { fileName, fileType: rule.type, mimeType: rule.mime, text };
}

function parseTxt(buffer: Buffer): string {
  if (buffer.includes(0)) {
    throw unprocessable('INVALID_TEXT_FILE', 'This file is binary, not a plain-text document.');
  }
  try {
    // fatal: true rejects invalid UTF-8 instead of silently inserting U+FFFD.
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false })
      .decode(buffer)
      .replace(/^﻿/, '');
  } catch {
    throw unprocessable('INVALID_TEXT_FILE', 'The text file is not valid UTF-8.');
  }
}

async function parsePdf(buffer: Buffer): Promise<string> {
  // Every PDF starts with "%PDF-" (allowing a little leading junk).
  if (!buffer.subarray(0, 1024).includes('%PDF-')) {
    throw unprocessable('INVALID_PDF', 'This file is not a valid PDF.');
  }
  // Copy: pdf.js takes ownership of the array it is given.
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const result = await parser.getText();
    return result.pages
      .map((p) => p.text.trim())
      .filter(Boolean)
      .join('\n\n');
  } catch {
    throw unprocessable('INVALID_PDF', 'The PDF could not be read. It may be corrupted or encrypted.');
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}
