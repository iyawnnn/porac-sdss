"use client";

import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";

export function AdminSidebarTrigger({ place }: { place: "sidebar" | "navbar" }) {
  const isMobile = useIsMobile();
  const { open, openMobile } = useSidebar();
  const sidebarOpen = isMobile ? openMobile : open;

  return (
    <SidebarTrigger
      data-trigger-place={place}
      // The header trigger hides once the sidebar opens, so hand keyboard focus to the sidebar's own
      // trigger instead of letting it fall to <body>. The mobile sheet manages its own focus.
      onClick={place === "navbar" && !isMobile
        ? () => requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-trigger-place="sidebar"]')?.focus())
        : undefined}
      className={cn(
        "transition-opacity duration-0 motion-reduce:transition-none",
        // In the header it only exists while the sidebar is closed, so the breadcrumb starts at the edge.
        sidebarOpen && place === "navbar" && "hidden",
        !sidebarOpen && place === "sidebar" && "pointer-events-none opacity-0",
      )}
    />
  );
}
