import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient, Role } from '@prisma/client';

const prisma = new PrismaClient();

const PASSWORD = process.env.SEED_PASSWORD ?? 'Password123!';

const organisations = [
  { slug: 'alpha', name: 'Alpha' },
  { slug: 'beta', name: 'Beta' },
];

const users = [
  { org: 'alpha', name: 'Alice Designer', email: 'designer@alpha.test', role: Role.DESIGNER },
  { org: 'alpha', name: 'Arun Reviewer', email: 'reviewer@alpha.test', role: Role.REVIEWER },
  { org: 'alpha', name: 'Maya Marketing', email: 'marketing@alpha.test', role: Role.MARKETING },
  { org: 'beta', name: 'Ben Reviewer', email: 'reviewer@beta.test', role: Role.REVIEWER },
  // Beta also gets a Designer and a Marketing user, so every role can be tried in both organisations.
  { org: 'beta', name: 'Bella Designer', email: 'designer@beta.test', role: Role.DESIGNER },
  { org: 'beta', name: 'Bruno Marketing', email: 'marketing@beta.test', role: Role.MARKETING },
];

const projects = [
  { org: 'alpha', name: 'Cedar Heights', description: 'Residential development (fictional).' },
  { org: 'beta', name: 'Maple Court', description: 'Residential development (fictional).' },
];

async function main() {
  const passwordHash = await bcrypt.hash(PASSWORD, 12);

  const orgIds = new Map<string, string>();
  for (const o of organisations) {
    const org = await prisma.organisation.upsert({
      where: { slug: o.slug },
      update: { name: o.name },
      create: o,
    });
    orgIds.set(o.slug, org.id);
  }

  for (const u of users) {
    await prisma.user.upsert({
      where: { email: u.email },
      // Re-seeding resets the password and role but never moves a user between orgs.
      update: { name: u.name, role: u.role, passwordHash, isActive: true },
      create: {
        name: u.name,
        email: u.email,
        role: u.role,
        passwordHash,
        organisationId: orgIds.get(u.org)!,
      },
    });
  }

  for (const p of projects) {
    const organisationId = orgIds.get(p.org)!;
    await prisma.project.upsert({
      where: { organisationId_name: { organisationId, name: p.name } },
      update: { description: p.description },
      create: { organisationId, name: p.name, description: p.description },
    });
  }

  console.log(
    `Seeded ${organisations.length} organisations, ${users.length} users and ${projects.length} projects.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
