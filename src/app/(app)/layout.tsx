import Link from "next/link";
import type { ReactNode } from "react";

import { GlobalSearch } from "@/components/layout/global-search";
import { MobileNav } from "@/components/layout/mobile-nav";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { UserMenu } from "@/components/layout/user-menu";
import { PRIMARY_NAV } from "@/config/navigation";
import { hasPermission, ROLE_LABELS } from "@/lib/auth/permissions";
import { requireOrgContext } from "@/server/auth/context";
import { getNotifications } from "@/server/services/notification.service";

import { NotificationBell } from "@/features/notification/components/notification-bell";

/**
 * Authenticated application shell.
 *
 * `requireOrgContext` runs on every render of this layout, so the whole
 * authenticated area is gated server-side rather than relying on middleware
 * alone. Navigation is filtered here — on the server — so a link to a module
 * the user cannot access is never sent to the browser at all.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const context = await requireOrgContext();
  const { notifications, unreadCount } = await getNotifications(context);

  const navItems = PRIMARY_NAV.filter(
    (item) =>
      item.permission === undefined ||
      hasPermission(context.role, item.permission),
  );

  return (
    <div className="flex min-h-svh">
      <aside className="bg-sidebar hidden w-64 shrink-0 flex-col border-r px-4 py-6 lg:flex">
        <Link
          href="/dashboard"
          className="mb-8 px-3 text-base font-semibold tracking-tight"
        >
          LeadFlow<span className="text-primary"> AI</span>
        </Link>
        <SidebarNav items={navItems} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="bg-background/80 sticky top-0 z-20 flex h-14 items-center gap-2 border-b px-4 backdrop-blur">
          <MobileNav items={navItems} />

          <div className="ml-auto flex items-center gap-1">
            <GlobalSearch />
            <NotificationBell
              notifications={notifications}
              unreadCount={unreadCount}
            />
            <ThemeToggle />
            <UserMenu
              name={context.name}
              email={context.email}
              roleLabel={ROLE_LABELS[context.role]}
            />
          </div>
        </header>

        <main className="min-w-0 flex-1 px-4 py-8 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
