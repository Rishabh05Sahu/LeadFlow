import type { Permission } from "@/lib/auth/permissions";

/**
 * Icon identifiers. Navigation is filtered on the server and rendered by a
 * client component, and React cannot serialize a function across that
 * boundary — so items carry an icon *name* and the client component resolves
 * it to a component.
 */
export type NavIconName =
  | "dashboard"
  | "leads"
  | "calls"
  | "campaigns"
  | "pipeline"
  | "tasks"
  | "appointments"
  | "properties"
  | "projects"
  | "team"
  | "settings";

export interface NavItem {
  label: string;
  href: string;
  icon: NavIconName;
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
    icon: "dashboard",
  },
  {
    label: "Leads",
    href: "/leads",
    icon: "leads",
    permission: "lead:read",
  },
  {
    label: "Calls",
    href: "/calls",
    icon: "calls",
    permission: "call:read",
  },
  {
    label: "Campaigns",
    href: "/campaigns",
    icon: "campaigns",
    permission: "call:bulk_place",
  },
  {
    label: "Pipeline",
    href: "/pipeline",
    icon: "pipeline",
    permission: "lead:read",
  },
  {
    label: "Tasks",
    href: "/tasks",
    icon: "tasks",
    permission: "task:read",
  },
  {
    label: "Appointments",
    href: "/appointments",
    icon: "appointments",
    permission: "appointment:read",
  },
  {
    label: "Properties",
    href: "/properties",
    icon: "properties",
    permission: "property:read",
  },
  {
    label: "Projects",
    href: "/projects",
    icon: "projects",
    permission: "property:read",
  },
  {
    label: "Team",
    href: "/team",
    icon: "team",
    permission: "user:read",
  },
  {
    label: "Settings",
    href: "/settings",
    icon: "settings",
    permission: "settings:read",
  },
];
