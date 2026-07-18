import type { UserRole } from "@prisma/client";
import type { DefaultSession } from "next-auth";

/**
 * Session augmentation.
 *
 * The tenant identity — `organizationId` and `role` — is carried in the signed
 * token so that authorization checks do not need a database round trip on every
 * request. Because the token is client-held, it is treated as a *claim*, not as
 * proof: anything destructive re-reads the user row server-side first.
 */
declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      organizationId: string | null;
      role: UserRole;
    } & DefaultSession["user"];
  }

  interface User {
    organizationId: string | null;
    role: UserRole;
  }
}

export {};
