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

const MEMBERS = [
  { email: "admin@skyline.test", name: "Priya Sharma", role: UserRole.ORG_ADMIN },
  { email: "manager@skyline.test", name: "Rahul Verma", role: UserRole.SALES_MANAGER },
  { email: "sales@skyline.test", name: "Anjali Nair", role: UserRole.SALES_EXECUTIVE },
  { email: "reception@skyline.test", name: "Vikram Rao", role: UserRole.RECEPTIONIST },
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

    process.stdout.write(
      `Seeded "${organization.name}" with ${MEMBERS.length} members.\n` +
        `Sign in as any of:\n` +
        MEMBERS.map((m) => `  ${m.email} / ${SEED_PASSWORD}\n`).join(""),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`Seed failed: ${String(error)}\n`);
  process.exitCode = 1;
});
