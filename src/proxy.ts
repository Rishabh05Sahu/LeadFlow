import NextAuth from "next-auth";
import { NextResponse } from "next/server";

import { authConfig } from "@/lib/auth/config";

const { auth } = NextAuth(authConfig);

/** Routes reachable without a session. Everything else requires one. */
const PUBLIC_ROUTES = ["/", "/sign-in", "/sign-up", "/invite"] as const;

/** Auth routes a signed-in user should be bounced away from. */
const AUTH_ROUTES = ["/sign-in", "/sign-up"] as const;

function matches(pathname: string, routes: readonly string[]): boolean {
  return routes.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}

/**
 * Route-level access control.
 *
 * Named `proxy.ts` because Next.js 16 deprecated the `middleware` file
 * convention in favour of this one; it runs at the same point in the request
 * lifecycle.
 *
 * This is the coarse first gate: it decides who may load a page at all. It is
 * not the authorization boundary — every server action and route handler
 * re-checks permissions independently, because middleware alone cannot protect
 * data, only navigation.
 */
export default auth((request) => {
  const { pathname } = request.nextUrl;

  // Checked for a *present user*, not merely a non-null session. Auth.js sets
  // `auth` to null when signed out but leaves it undefined if session
  // resolution throws, and `undefined !== null` would have treated an errored
  // session as authenticated — failing open on the route guard.
  const isSignedIn = request.auth?.user != null;

  if (isSignedIn && matches(pathname, AUTH_ROUTES)) {
    return NextResponse.redirect(new URL("/dashboard", request.nextUrl));
  }

  if (!isSignedIn && !matches(pathname, PUBLIC_ROUTES)) {
    const signInUrl = new URL("/sign-in", request.nextUrl);
    // Preserve the destination so sign-in can return the user to it.
    signInUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(signInUrl);
  }

  return NextResponse.next();
});

export const config = {
  /**
   * Skip Next internals, anything with a file extension, and the whole of
   * `/api`.
   *
   * API routes authenticate themselves — the Auth.js handlers manage their own
   * session, and webhooks verify a provider signature. Running them through a
   * guard that redirects unauthenticated requests to the sign-in page would
   * bounce every inbound webhook with a 307 it cannot follow, so the delivery
   * would simply never arrive.
   */
  matcher: ["/((?!api|_next/static|_next/image|.*\\..*).*)"],
};
