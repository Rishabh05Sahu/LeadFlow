"use client";

import {
  Building2,
  CalendarDays,
  CheckSquare,
  Columns3,
  Contact,
  PhoneCall,
  Layers,
  LayoutDashboard,
  Megaphone,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

import type { NavIconName, NavItem } from "@/config/navigation";

/**
 * Resolves a serializable icon name to its component. This mapping lives in
 * the client bundle because the icons are functions, which cannot cross the
 * server/client boundary as props.
 */
const NAV_ICONS: Record<NavIconName, LucideIcon> = {
  dashboard: LayoutDashboard,
  leads: Contact,
  calls: PhoneCall,
  campaigns: Megaphone,
  pipeline: Columns3,
  tasks: CheckSquare,
  appointments: CalendarDays,
  properties: Building2,
  projects: Layers,
  team: Users,
  settings: Settings,
};

interface SidebarNavProps {
  /** Items already filtered by the caller's permissions on the server. */
  items: readonly NavItem[];
  onNavigate?: () => void;
}

/**
 * Primary navigation list.
 *
 * A client component only because highlighting the active route requires the
 * current pathname.
 */
export function SidebarNav({ items, onNavigate }: SidebarNavProps) {
  const pathname = usePathname();

  return (
    <nav aria-label="Primary" className="flex flex-col gap-1">
      {items.map((item) => {
        // Treat nested routes as part of their section, so /settings/billing
        // still highlights Settings.
        const isActive =
          pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = NAV_ICONS[item.icon];

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
              "focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none",
              isActive
                ? "bg-secondary text-secondary-foreground"
                : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
