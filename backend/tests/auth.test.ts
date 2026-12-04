import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';

// Requires the database to be migrated and seeded: `npm run db:migrate && npm run db:seed`.
const app = createApp();
const PASSWORD = process.env.SEED_PASSWORD ?? 'Password123!';

const accounts = {
  alphaDesigner: { email: 'designer@alpha.test', role: 'DESIGNER', org: 'alpha' },
  alphaReviewer: { email: 'reviewer@alpha.test', role: 'REVIEWER', org: 'alpha' },
  alphaMarketing: { email: 'marketing@alpha.test', role: 'MARKETING', org: 'alpha' },
  betaReviewer: { email: 'reviewer@beta.test', role: 'REVIEWER', org: 'beta' },
} as const;

type Account = (typeof accounts)[keyof typeof accounts];

async function login(account: Account, password = PASSWORD) {
  return request(app).post('/api/auth/login').send({ email: account.email, password });
}

function refreshCookie(res: request.Response): string {
  const raw = (res.headers['set-cookie'] as unknown as string[] | undefined)?.find((c) =>
    c.startsWith('refresh_token='),
  );
  if (!raw) throw new Error('no refresh cookie set');
  return raw.split(';')[0];
}

afterAll(() => prisma.$disconnect());

describe('login', () => {
  it.each(Object.entries(accounts))('logs in %s with the right role and organisation', async (_n, acc) => {
    const res = await login(acc);
    expect(res.status).toBe(200);
    expect(res.body.data.user.role).toBe(acc.role);
    expect(res.body.data.user.organisation.slug).toBe(acc.org);
    expect(res.body.data.accessToken).toBeTypeOf('string');
    expect(res.body.data.user.passwordHash).toBeUndefined();
    // Refresh token only travels in an httpOnly cookie, never in the body.
    expect(JSON.stringify(res.body)).not.toContain('refreshToken');
    const cookie = (res.headers['set-cookie'] as unknown as string[])[0];
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Path=\/api\/auth/i);
  });

  it('rejects a wrong password and an unknown email with the same message', async () => {
    const wrong = await login(accounts.alphaDesigner, 'nope-nope');
    const unknown = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ghost@alpha.test', password: 'nope-nope' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
  });

  it('validates the request body', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'not-an-email' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('access token', () => {
  it('is required for /me', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
  });

  it('returns the current user on /me', async () => {
    const { body } = await login(accounts.betaReviewer);
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${body.data.accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe(accounts.betaReviewer.email);
  });

  it('rejects garbage, wrong-secret and alg=none tokens', async () => {
    const forged = jwt.sign({ sub: 'x', org: 'y', role: 'REVIEWER' }, 'a-different-secret-that-is-long-enough!!');
    const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(
      '{"sub":"x","role":"REVIEWER"}',
    ).toString('base64url')}.`;
    for (const token of ['garbage', forged, none]) {
      const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(401);
    }
  });
});

describe('role-based access control', () => {
  const routeFor = { DESIGNER: 'designer', REVIEWER: 'reviewer', MARKETING: 'marketing' } as const;

  it.each(Object.entries(accounts))('%s can only open their own dashboard endpoint', async (_n, acc) => {
    const { body } = await login(acc);
    const token = body.data.accessToken as string;
    for (const [role, path] of Object.entries(routeFor)) {
      const res = await request(app)
        .get(`/api/dashboard/${path}`)
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(role === acc.role ? 200 : 403);
    }
  });

  it('returns 401 when no token is sent', async () => {
    expect((await request(app).get('/api/dashboard/reviewer')).status).toBe(401);
  });

  it('scopes the dashboard to the caller\'s organisation', async () => {
    const alpha = await login(accounts.alphaReviewer);
    const beta = await login(accounts.betaReviewer);
    const a = await request(app)
      .get('/api/dashboard/reviewer')
      .set('Authorization', `Bearer ${alpha.body.data.accessToken}`);
    const b = await request(app)
      .get('/api/dashboard/reviewer')
      .set('Authorization', `Bearer ${beta.body.data.accessToken}`);
    expect(a.body.data.organisation.slug).toBe('alpha');
    expect(b.body.data.organisation.slug).toBe('beta');
  });
});

describe('refresh tokens', () => {
  it('rotates the refresh token and issues a new access token', async () => {
    const first = await login(accounts.alphaMarketing);
    const cookie1 = refreshCookie(first);

    const second = await request(app).post('/api/auth/refresh').set('Cookie', cookie1);
    expect(second.status).toBe(200);
    expect(second.body.data.accessToken).toBeTypeOf('string');
    expect(second.body.data.user.role).toBe('MARKETING');
    expect(refreshCookie(second)).not.toBe(cookie1);
  });

  it('fails without a cookie', async () => {
    expect((await request(app).post('/api/auth/refresh')).status).toBe(401);
  });

  it('revokes the whole session family when an old token is replayed', async () => {
    const first = await login(accounts.alphaDesigner);
    const cookie1 = refreshCookie(first);
    const second = await request(app).post('/api/auth/refresh').set('Cookie', cookie1);
    const cookie2 = refreshCookie(second);

    // Pretend the rotation happened a while ago so we are outside the grace window.
    await prisma.refreshToken.updateMany({
      where: { revokedAt: { not: null }, user: { email: accounts.alphaDesigner.email } },
      data: { revokedAt: new Date(Date.now() - 60_000) },
    });

    const replay = await request(app).post('/api/auth/refresh').set('Cookie', cookie1);
    expect(replay.status).toBe(401);

    // The legitimate newest token is dead too: theft is assumed.
    const afterReplay = await request(app).post('/api/auth/refresh').set('Cookie', cookie2);
    expect(afterReplay.status).toBe(401);
  });

  it('logout revokes the session', async () => {
    const res = await login(accounts.alphaReviewer);
    const cookie = refreshCookie(res);
    expect((await request(app).post('/api/auth/logout').set('Cookie', cookie)).status).toBe(204);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', cookie)).status).toBe(401);
  });

  it('stops working when the user is deactivated', async () => {
    const res = await login(accounts.betaReviewer);
    const token = res.body.data.accessToken as string;
    await prisma.user.update({ where: { email: accounts.betaReviewer.email }, data: { isActive: false } });
    try {
      const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
      expect(me.status).toBe(401);
      const refreshed = await request(app).post('/api/auth/refresh').set('Cookie', refreshCookie(res));
      expect(refreshed.status).toBe(401);
    } finally {
      await prisma.user.update({ where: { email: accounts.betaReviewer.email }, data: { isActive: true } });
    }
  });
});
