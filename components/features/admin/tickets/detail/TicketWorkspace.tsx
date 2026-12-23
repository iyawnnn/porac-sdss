"use client";

import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Tabs as TabsPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

export const TICKET_TABS = ["evidence", "decision-support", "operations", "activity"] as const;
export type TicketTab = (typeof TICKET_TABS)[number];

export interface TicketTabDefinition {
  value: TicketTab;
  label: string;
  // A small count beside the label (reports, active Work Orders, events).
  count?: number;
  content: ReactNode;
}

const TabContext = createContext<(tab: TicketTab, targetId?: string) => void>(() => {});

function isTicketTab(value: string | null): value is TicketTab {
  return value !== null && (TICKET_TABS as readonly string[]).includes(value);
}

// Ticket Detail's tabbed workspace. The selected tab lives in the URL (?tab=), written with
// history.replaceState (Next.js keeps useSearchParams in step without a server round trip), so it
// survives a refresh after an action and Back/Forward from another page, and adds no history entries
// of its own. Every panel stays mounted and is only hidden, so a half-typed reason, the selected
// photo or report, and Work Order edits survive switching tabs.
export function TicketWorkspace({ header, tabs }: { header: ReactNode; tabs: TicketTabDefinition[] }) {
  const searchParams = useSearchParams();
  const requested = searchParams.get("tab");
  const active: TicketTab = isTicketTab(requested) ? requested : "evidence";
  // A TabLink's target in another tab is scrolled to once that panel shows, which commits on the
  // render after the click.
  const pendingJump = useRef<string | null>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  // Sections differ in height; a stable scrollbar gutter keeps the page from shifting sideways
  // when switching between a short section and a long one.
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.style.scrollbarGutter;
    root.style.scrollbarGutter = "stable";
    return () => {
      root.style.scrollbarGutter = previous;
    };
  }, []);
  useEffect(() => {
    if (pendingJump.current && focusTarget(pendingJump.current)) pendingJump.current = null;
  });

  const selectTab = useCallback(
    (tab: TicketTab, targetId?: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (tab === "evidence") params.delete("tab");
      else params.set("tab", tab);
      const query = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
      if (targetId) {
        if (!(tab === active && focusTarget(targetId))) pendingJump.current = targetId;
      } else if (tab !== active) {
        // Scrolled past the tab bar: start the new section at its top instead of mid-page.
        const anchor = anchorRef.current;
        const headerHeight = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--app-header-height")) || 56;
        if (anchor && anchor.getBoundingClientRect().top < headerHeight) {
          window.scrollTo({ top: window.scrollY + anchor.getBoundingClientRect().top - headerHeight });
        }
      }
    },
    [searchParams, active],
  );

  return (
    <TabContext.Provider value={selectTab}>
      <TabsPrimitive.Root className="flex min-w-0 flex-col gap-4" onValueChange={(value) => selectTab(value as TicketTab)} value={active}>
        {header}
        <div aria-hidden="true" className="-mb-4" ref={anchorRef} />
        {/* Sticks under the global header (z-50), above page content and Leaflet's isolated panes. */}
        <TabsPrimitive.List
          aria-label="Ticket sections"
          className="sticky top-(--app-header-height) z-20 -mx-4 flex gap-6 overflow-x-auto border-b border-border bg-background px-4 [scrollbar-width:none] md:-mx-6 md:px-6"
        >
          {tabs.map((tab) => (
            <TabsPrimitive.Trigger
              className="group inline-flex min-h-10 shrink-0 items-center gap-2 text-[13px] whitespace-nowrap text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:shadow-[inset_0_-2px_0_var(--brand)]"
              key={tab.value}
              value={tab.value}
            >
              {tab.label}
              {tab.count !== undefined && (
                <span className="inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-muted px-[5px] font-mono text-[10px] text-muted-foreground tabular-nums group-data-[state=active]:bg-foreground group-data-[state=active]:text-background">
                  {tab.count}
                </span>
              )}
            </TabsPrimitive.Trigger>
          ))}
        </TabsPrimitive.List>
        {tabs.map((tab) => (
          <TabsPrimitive.Content className="min-w-0 outline-none data-[state=inactive]:hidden" forceMount key={tab.value} value={tab.value}>
            {tab.content}
          </TabsPrimitive.Content>
        ))}
      </TabsPrimitive.Root>
    </TabContext.Provider>
  );
}

// Scrolls to and focuses a visible element; false while it is still hidden.
function focusTarget(id: string): boolean {
  const target = document.getElementById(id);
  if (!target || target.getClientRects().length === 0) return false;
  // Instant: a smooth scroll is cancelled by the router re-render that follows the URL update.
  target.scrollIntoView({ block: "start" });
  if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: true });
  return true;
}

// A link to another section of the workspace ("Go to Work Orders"): switches the tab, then scrolls
// to and focuses the named element.
export function TabLink({ tab, target, className, children }: { tab: TicketTab; target?: string; className?: string; children: ReactNode }) {
  const selectTab = useContext(TabContext);
  return (
    <a
      className={cn("inline-flex min-h-6 items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline max-md:min-h-10", className)}
      href={`?tab=${tab}${target ? `#${target}` : ""}`}
      onClick={(event) => {
        event.preventDefault();
        selectTab(tab, target);
      }}
    >
      {children}
    </a>
  );
}
