import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Role } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { unauthorized } from '../lib/errors';
import { generateRefreshToken, hashRefreshToken, signAccessToken } from '../lib/tokens';

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  organisation: { id: string; name: string; slug: string };
}

export interface AuthResult {
  user: SessionUser;
  accessToken: string;
  refreshToken: string;
}

// If two tabs refresh at the same moment, the loser presents a token that was
// rotated a split second ago. That is a race, not theft, so inside this window
// we reject the request without revoking the whole session family.
const ROTATION_GRACE_MS = 10_000;

// Compared against when the email is unknown so response time does not reveal
// which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

const userSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  organisation: { select: { id: true, name: true, slug: true } },
} as const;

function refreshExpiry(): Date {
  return new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
}

function toSessionUser(u: {
  id: string;
  name: string;
  email: string;
  role: Role;
  organisation: { id: string; name: string; slug: string };
}): SessionUser {
  return { id: u.id, name: u.name, email: u.email, role: u.role, organisation: u.organisation };
}

async function issueTokens(user: SessionUser, familyId: string, tx = prisma) {
  const { token, hash } = generateRefreshToken();
  const record = await tx.refreshToken.create({
    data: { userId: user.id, familyId, tokenHash: hash, expiresAt: refreshExpiry() },
  });
  const accessToken = signAccessToken({ sub: user.id, org: user.organisation.id, role: user.role });
  return { accessToken, refreshToken: token, refreshTokenId: record.id };
}

export async function login(email: string, password: string): Promise<AuthResult> {
  const found = await prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: { ...userSelect, passwordHash: true },
  });

  const passwordOk = await bcrypt.compare(password, found?.passwordHash ?? DUMMY_HASH);
  if (!found || !passwordOk || !found.isActive) {
    throw unauthorized('Invalid email or password');
  }

  const user = toSessionUser(found);
  const tokens = await issueTokens(user, crypto.randomUUID());
  return { user, accessToken: tokens.accessToken, refreshToken: tokens.refreshToken };
}

export async function refresh(rawToken: string): Promise<AuthResult> {
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(rawToken) },
    include: { user: { select: userSelect } },
  });

  if (!stored) throw unauthorized('Invalid session');

  if (stored.revokedAt) {
    const justRotated =
      stored.replacedBy !== null && Date.now() - stored.revokedAt.getTime() < ROTATION_GRACE_MS;
    if (!justRotated) {
      // A rotated or logged-out token is being replayed: assume it was stolen
      // and end every session descended from the same login.
      await prisma.refreshToken.updateMany({
        where: { familyId: stored.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    throw unauthorized('Session expired, please sign in again');
  }

  if (stored.expiresAt <= new Date() || !stored.user.isActive) {
    throw unauthorized('Session expired, please sign in again');
  }

  const user = toSessionUser(stored.user);

  return prisma.$transaction(async (tx) => {
    // Atomic claim: only one concurrent request can flip revokedAt from null.
    const claimed = await tx.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (claimed.count !== 1) throw unauthorized('Session expired, please sign in again');

    const next = await issueTokens(user, stored.familyId, tx as typeof prisma);
    await tx.refreshToken.update({
      where: { id: stored.id },
      data: { replacedBy: next.refreshTokenId },
    });
    return { user, accessToken: next.accessToken, refreshToken: next.refreshToken };
  });
}

export async function logout(rawToken: string | undefined): Promise<void> {
  if (!rawToken) return;
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(rawToken) },
    select: { familyId: true },
  });
  if (!stored) return;
  await prisma.refreshToken.updateMany({
    where: { familyId: stored.familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function getSessionUser(userId: string): Promise<SessionUser | null> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: userSelect });
  return u && u.isActive ? toSessionUser(u) : null;
}
