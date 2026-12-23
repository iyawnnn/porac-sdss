"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRightIcon, Building2Icon, ImageOffIcon, MapPinIcon } from "lucide-react";
import type { AdminTicketGeoRow } from "@/lib/types/admin-tickets";
import { getCategoryMarkerSpec, glyphColor } from "@/lib/gis/categoryMarker";
import { Button } from "@/components/ui/button";
import { StatusPill } from "../shared/StatusPill";

// One ticket's preview: the desktop marker popup and the phone bottom sheet share it.
export function TicketPopup({ ticket }: { ticket: AdminTicketGeoRow }) {
  const [imageFailed, setImageFailed] = useState(false);
  const title = ticket.title ?? ticket.category;
  const { icon: Icon, color } = getCategoryMarkerSpec(ticket.category);

  return (
    <div className="flex min-w-0 flex-col gap-3 font-sans text-sm text-popover-foreground">
      <div className="flex items-start gap-2.5 pr-6">
        <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-lg" style={{ background: color }}>
          <Icon color={glyphColor(color)} size={16} strokeWidth={2.25} />
        </span>
        <div className="min-w-0">
          <p className="truncate text-xs text-muted-foreground" title={ticket.category}>
            <span className="font-mono">#{ticket.id}</span> · {ticket.category}
          </p>
          <p className="line-clamp-2 text-sm/5 font-semibold wrap-anywhere">{title}</p>
        </div>
      </div>
      {ticket.image_url && !imageFailed ? (
        // eslint-disable-next-line @next/next/no-img-element -- Report media is served by the API.
        <img alt={`Photo submitted for ${title} in ${ticket.barangay_name}`} className="aspect-video w-full rounded-lg bg-muted object-cover" onError={() => setImageFailed(true)} src={ticket.image_url} />
      ) : (
        <div aria-label="No submitted image" className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-muted text-xs text-muted-foreground" role="img">
          <ImageOffIcon aria-hidden="true" className="size-3.5" />
          No photo
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
        <StatusPill status={ticket.status} />
        <span className="inline-flex items-center gap-1 text-muted-foreground">
          <MapPinIcon aria-hidden="true" className="size-3.5" />
          <span className="sr-only">Barangay:</span>
          <span className="text-foreground">{ticket.barangay_name}</span>
        </span>
        <span className="inline-flex items-center gap-1 text-muted-foreground">
          <Building2Icon aria-hidden="true" className="size-3.5" />
          <span className="sr-only">Assigned office:</span>
          <span className="text-foreground">{ticket.assigned_office}</span>
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
        <p className="text-xs text-muted-foreground">
          Operational Priority{" "}
          <span className="font-mono font-semibold text-foreground tabular-nums">{ticket.priority_index === null ? "—" : ticket.priority_index}</span>
          {ticket.priority_index !== null && <span className="tabular-nums">/100</span>}
        </p>
        <Button asChild className="max-md:min-h-10" size="sm">
          <Link href={`/admin/tickets/${ticket.id}`}>
            View ticket
            <ArrowRightIcon aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </div>
  );
}
