import { LayoutDashboard, Settings, Users, type LucideIcon } from "lucide-react";

import type { Permission } from "@/lib/auth/permissions";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Permission required to see the item. Undefined means always visible. */
  permission?: Permission;
}

/**
 * Primary navigation.
 *
 * Only routes that exist are listed. The remaining modules from the product
 * specification — Leads, Properties, Pipeline, Conversations, Analytics and the
 * rest — are added here as each is built, so the sidebar never advertises a
 * destination that does not resolve.
 *
 * Hiding an item is a usability affordance, never a security control: the
 * route and every action behind it enforce the same permission server-side.
 */
export const PRIMARY_NAV: readonly NavItem[] = [
  {
    label: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    label: "Team",
    href: "/team",
    icon: Users,
    permission: "user:read",
  },
  {
    label: "Settings",
    href: "/settings",
    icon: Settings,
    permission: "settings:read",
  },
];
