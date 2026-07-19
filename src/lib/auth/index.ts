import { PrismaAdapter } from "@auth/prisma-adapter";
import { UserStatus } from "@prisma/client";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";

import { env, isGoogleAuthEnabled } from "@/config/env";
import { authConfig } from "@/lib/auth/config";
import { verifyPassword } from "@/lib/auth/password";
import { createLogger } from "@/lib/logger";
import { prisma } from "@/server/db/prisma";

import { signInSchema } from "@/features/auth/schemas/auth.schema";

const log = createLogger("auth");

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: PrismaAdapter(prisma),
  secret: env.AUTH_SECRET,

  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },

      /**
       * Returns the user on success, or null on any failure.
       *
       * Every rejection path returns the same null result and does comparable
       * work, so a caller cannot distinguish "no such account" from "wrong
       * password" from "account suspended" by response or timing.
       */
      async authorize(credentials) {
        const parsed = signInSchema.safeParse(credentials);
        if (!parsed.success) {
          return null;
        }

        const { email, password } = parsed.data;

        const user = await prisma.user.findUnique({
          where: { email },
          select: {
            id: true,
            email: true,
            name: true,
            image: true,
            passwordHash: true,
            organizationId: true,
            role: true,
            status: true,
            deletedAt: true,
          },
        });

        const passwordMatches = await verifyPassword(
          password,
          user?.passwordHash ?? null,
        );

        if (user === null || !passwordMatches) {
          log.info({ email }, "sign-in rejected: bad credentials");
          return null;
        }

        if (user.deletedAt !== null || user.status !== UserStatus.ACTIVE) {
          log.warn(
            { userId: user.id, status: user.status },
            "sign-in rejected: account not active",
          );
          return null;
        }

        await prisma.user.update({
          where: { id: user.id },
          data: { lastLoginAt: new Date() },
        });

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image,
          organizationId: user.organizationId,
          role: user.role,
        };
      },
    }),

    ...(isGoogleAuthEnabled
      ? [
          Google({
            clientId: env.AUTH_GOOGLE_ID ?? "",
            clientSecret: env.AUTH_GOOGLE_SECRET ?? "",
            allowDangerousEmailAccountLinking: false,
          }),
        ]
      : []),
  ],

  callbacks: {
    ...authConfig.callbacks,

    /**
     * Google is a sign-*in* method, never a sign-*up* method.
     *
     * Letting an unknown Google account through would create a user with no
     * organization and no invitation — an account that bypasses the invite
     * flow entirely. New tenants must come through sign-up; new members must
     * come through an invitation.
     */
    async signIn({ user, account }) {
      if (account?.provider !== "google") {
        return true;
      }

      if (typeof user.email !== "string") {
        return false;
      }

      const existing = await prisma.user.findUnique({
        where: { email: user.email },
        select: { id: true, status: true, deletedAt: true },
      });

      if (existing === null) {
        log.info({ email: user.email }, "google sign-in rejected: no account");
        return "/sign-in?error=NoAccount";
      }

      if (
        existing.deletedAt !== null ||
        existing.status !== UserStatus.ACTIVE
      ) {
        return "/sign-in?error=AccountInactive";
      }

      return true;
    },
  },
});
