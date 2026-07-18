"use client";

import { Menu } from "lucide-react";
import { useState } from "react";

import { SidebarNav } from "@/components/layout/sidebar-nav";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

import type { NavItem } from "@/config/navigation";

/** Slide-out navigation for viewports below the `lg` breakpoint. */
export function MobileNav({ items }: { items: readonly NavItem[] }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="size-5" aria-hidden />
        </Button>
      </SheetTrigger>

      <SheetContent side="left" className="w-64 px-4 py-6">
        <SheetHeader className="p-0">
          <SheetTitle className="px-3 text-left text-base tracking-tight">
            LeadFlow<span className="text-primary"> AI</span>
          </SheetTitle>
        </SheetHeader>

        <div className="mt-8">
          {/* Closing on navigation keeps the sheet from covering the new page. */}
          <SidebarNav items={items} onNavigate={() => setIsOpen(false)} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
