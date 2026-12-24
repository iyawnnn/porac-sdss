"use client";

import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { Hint } from "@/components/ui/tooltip";
import type { AdminTicketRow } from "@/lib/types/admin-tickets";
import { relativeAge } from "@/lib/utils/ui/time";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { StatusPill } from "../../shared/StatusPill";
import { isColumnVisible, QUEUE_ROW_PADDING, type QueueColumnKey, type QueueColumnVisibility } from "./columns";

// The citizen-dispute flag reuses the rejected status tokens rather than raw
// palette classes, which docs/design-system.md §7 bans for semantic color.
const DISPUTED_BADGE_CLASS =
  "inline-flex h-[17px] items-center rounded-[4px] bg-status-rejected-tint px-1.5 text-[10px] font-semibold tracking-[0.04em] uppercase whitespace-nowrap text-status-rejected-ink";

// Old combined drainage ticket awaiting category correction (migration 0035,
// handoff Decision 13) — the warning tokens, same chip shape as Disputed.
const CATEGORY_REVIEW_BADGE_CLASS =
  "inline-flex h-[17px] items-center rounded-[4px] bg-warning-tint px-1.5 text-[10px] font-semibold tracking-[0.04em] uppercase whitespace-nowrap text-warning-ink";

export function QueueRow({
  ticket,
  detailHref,
  selected,
  focused,
  columnVisibility,
  gridTemplateColumns,
  onToggleSelect,
  onFocus,
}: {
  ticket: AdminTicketRow;
  detailHref: string;
  selected: boolean;
  focused: boolean;
  columnVisibility: QueueColumnVisibility;
  gridTemplateColumns: string;
  onToggleSelect: () => void;
  onFocus: () => void;
}) {
  const show = (key: QueueColumnKey) => isColumnVisible(columnVisibility, key);

  return (
    <div
      className={`grid min-h-11 items-center gap-2 border-b border-border px-3 transition-colors hover:bg-muted/40 ${
        selected ? "bg-primary/5 shadow-[inset_2px_0_0_var(--brand)]" : ""
      } ${focused ? "outline outline-2 -outline-offset-2 outline-ring" : ""}`}
      data-ticket-row={ticket.id}
      data-priority-index={ticket.priority_index ?? ""}
      onMouseDown={onFocus}
      role="row"
      style={{ gridTemplateColumns, paddingTop: QUEUE_ROW_PADDING, paddingBottom: QUEUE_ROW_PADDING }}
    >
      {/* Every direct child of the grid is a cell. The checkbox gets a wrapper
          rather than role="cell" on the control itself, which would clobber the
          role that makes it announce as a checkbox. */}
      <span role="cell">
        <Checkbox
          aria-label={`Select ticket ${ticket.id}`}
          checked={selected}
          className="relative after:absolute after:-inset-1.5"
          onCheckedChange={onToggleSelect}
        />
      </span>

      <div className="min-w-0" role="cell">
        <Link
          className="block truncate text-[13px] leading-[17px] font-medium hover:text-primary hover:underline"
          href={detailHref}
          title={ticket.title ?? undefined}
        >
          {ticket.title ?? `Ticket #${ticket.id}`}
        </Link>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
          <span className="font-mono tabular-nums">#{ticket.id}</span>
          {ticket.disputed_at && <span className={DISPUTED_BADGE_CLASS}>Disputed</span>}
          {ticket.category_review_required && <span className={CATEGORY_REVIEW_BADGE_CLASS}>Category review</span>}
        </div>
        {/* Advisory DENR-MGB Hazard Information (manuscript revision Phase 4,
            step 4b), only for the categories it covers (and Lahar's "no
            automated classification"). The source's own terms, never a score. */}
        {ticket.hazard_applicability && ticket.hazard_applicability !== "not_applicable" && (
          <div
            className="truncate text-[11px] text-muted-foreground"
            data-testid={`queue-hazard-${ticket.id}`}
            title={`Hazard Information (advisory): ${ticket.hazard_summary}`}
          >
            {ticket.hazard_summary}
          </div>
        )}
      </div>

      {show("category") && (
        <span className="line-clamp-2 text-[13px] leading-[17px] text-muted-foreground" role="cell" title={ticket.category}>
          {ticket.category}
        </span>
      )}

      {show("barangay") && (
        <span className="truncate text-[13px]" role="cell" title={ticket.barangay_name}>
          {ticket.barangay_name}
        </span>
      )}

      {show("members") && (
        <span className="text-center font-mono text-[13px] tabular-nums text-muted-foreground" role="cell">
          {ticket.member_count}
        </span>
      )}

      {show("priority") && (
        <span className="text-center font-mono text-[13px] font-semibold tabular-nums" role="cell">
          {ticket.priority_index === null ? "—" : `${ticket.priority_index}/100`}
        </span>
      )}

      {show("office") && (
        <span className="font-mono text-[11px] tracking-[0.02em] text-muted-foreground" role="cell">
          {ticket.assigned_office}
        </span>
      )}

      {show("status") && (
        <span className="text-center" role="cell">
          {/* A plain pill: status changes happen on Ticket Detail or through the bulk bar. */}
          <StatusPill status={ticket.status} />
        </span>
      )}

      {show("created") && (
        <span className="text-right tabular-nums" role="cell">
          <span className="block text-xs text-muted-foreground">
            {new Date(ticket.created_at).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
              year: "numeric",
            })}
          </span>
          <span className="block text-[11px] text-muted-foreground/80">
            {relativeAge(ticket.created_at, ticket.status)}
          </span>
        </span>
      )}

      {/* One action, as on Flagged Reports: open the full Ticket Detail page. Selecting stays on
          the checkbox and status steps on the status menu, so no row overflow menu is needed. */}
      <span className="flex justify-center" role="cell">
        <Hint label="Open ticket">
          <Button asChild className="size-7 text-muted-foreground hover:text-foreground" size="icon" variant="ghost">
            <Link aria-label={`Open ticket ${ticket.id}`} href={detailHref}>
              <ArrowRightIcon aria-hidden="true" className="size-4" strokeWidth={1.75} />
            </Link>
          </Button>
        </Hint>
      </span>
    </div>
  );
}
