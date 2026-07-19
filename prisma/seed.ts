import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, UserRole, UserStatus } from "@prisma/client";
import bcrypt from "bcryptjs";
import "dotenv/config";

/**
 * Development seed.
 *
 * Creates one consultancy with a member at every role, so permission
 * boundaries can be exercised by signing in as each. Idempotent: re-running it
 * updates the existing records rather than duplicating them.
 *
 * Refuses to run against production — this inserts known credentials.
 */

const SEED_PASSWORD = "leadflow123";
const ORGANIZATION_SLUG = "skyline-realty";

/**
 * A second, unrelated tenant.
 *
 * Its only purpose is to make cross-tenant leakage detectable: if any of its
 * members ever appear inside Skyline Realty's workspace, organization scoping
 * has failed. A single-tenant database cannot prove isolation.
 */
const RIVAL_SLUG = "meridian-estates";
const RIVAL_MEMBERS = [
  {
    email: "admin@meridian.test",
    name: "Kavita Desai",
    role: UserRole.ORG_ADMIN,
  },
  {
    email: "sales@meridian.test",
    name: "Arjun Menon",
    role: UserRole.SALES_EXECUTIVE,
  },
] as const;

const MEMBERS = [
  {
    email: "admin@skyline.test",
    name: "Priya Sharma",
    role: UserRole.ORG_ADMIN,
  },
  {
    email: "manager@skyline.test",
    name: "Rahul Verma",
    role: UserRole.SALES_MANAGER,
  },
  {
    email: "sales@skyline.test",
    name: "Anjali Nair",
    role: UserRole.SALES_EXECUTIVE,
  },
  {
    email: "reception@skyline.test",
    name: "Vikram Rao",
    role: UserRole.RECEPTIONIST,
  },
  { email: "viewer@skyline.test", name: "Meera Iyer", role: UserRole.VIEWER },
] as const;

async function main(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to seed a production database.");
  }

  const connectionString = process.env.DIRECT_URL;

  if (connectionString === undefined || connectionString === "") {
    throw new Error("DIRECT_URL is not set.");
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });

  try {
    const organization = await prisma.organization.upsert({
      where: { slug: ORGANIZATION_SLUG },
      update: {},
      create: {
        name: "Skyline Realty",
        slug: ORGANIZATION_SLUG,
        email: "hello@skyline.test",
        phone: "+91 98765 43210",
        address: "MG Road, Bengaluru",
      },
      select: { id: true, name: true },
    });

    const passwordHash = await bcrypt.hash(SEED_PASSWORD, 12);

    for (const member of MEMBERS) {
      await prisma.user.upsert({
        where: { email: member.email },
        update: { role: member.role, status: UserStatus.ACTIVE },
        create: {
          email: member.email,
          name: member.name,
          passwordHash,
          role: member.role,
          status: UserStatus.ACTIVE,
          organizationId: organization.id,
        },
      });
    }

    const rival = await prisma.organization.upsert({
      where: { slug: RIVAL_SLUG },
      update: {},
      create: {
        name: "Meridian Estates",
        slug: RIVAL_SLUG,
        email: "hello@meridian.test",
      },
      select: { id: true, name: true },
    });

    for (const member of RIVAL_MEMBERS) {
      await prisma.user.upsert({
        where: { email: member.email },
        update: { role: member.role, status: UserStatus.ACTIVE },
        create: {
          email: member.email,
          name: member.name,
          passwordHash,
          role: member.role,
          status: UserStatus.ACTIVE,
          organizationId: rival.id,
        },
      });
    }

    process.stdout.write(
      `Seeded "${organization.name}" with ${MEMBERS.length} members.\n` +
        `Sign in as any of:\n` +
        MEMBERS.map((m) => `  ${m.email} / ${SEED_PASSWORD}\n`).join("") +
        `\nAlso seeded "${rival.name}" (${RIVAL_MEMBERS.length} members) as a\n` +
        `separate tenant, so cross-organization leakage is detectable.\n`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`Seed failed: ${String(error)}\n`);
  process.exitCode = 1;
});
