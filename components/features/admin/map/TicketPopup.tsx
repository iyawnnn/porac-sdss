"use client";

import { useState } from "react";
import Link from "next/link";
import { ImageOffIcon } from "lucide-react";
import type { AdminTicketGeoRow } from "@/lib/types/admin-tickets";
import { getCategoryMarkerSpec, glyphColor } from "@/lib/gis/categoryMarker";
import { Button } from "@/components/ui/button";
import { StatusPill } from "../shared/StatusPill";

export function TicketPopup({ ticket }: { ticket: AdminTicketGeoRow }) {
  const [imageFailed, setImageFailed] = useState(false);
  const title = ticket.title ?? ticket.category;
  const { icon: Icon, color } = getCategoryMarkerSpec(ticket.category);
  const details = [
    ["Barangay", ticket.barangay_name],
    ["Assigned office", ticket.assigned_office],
    ["Operational Priority", ticket.priority_index === null ? "—" : `${ticket.priority_index}/100`],
  ];

  return (
    <div className="flex min-w-0 flex-col gap-3 font-sans text-sm text-popover-foreground">
      <div className="flex items-start gap-2.5 pr-8">
        <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-lg" style={{ background: color }}>
          <Icon color={glyphColor(color)} size={16} strokeWidth={2.25} />
        </span>
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{ticket.category} · Ticket #{ticket.id}</p>
          <p className="mb-1 text-sm/5 font-semibold wrap-anywhere">{title}</p>
          <StatusPill status={ticket.status} />
        </div>
      </div>
      {ticket.image_url && !imageFailed ? (
        // eslint-disable-next-line @next/next/no-img-element -- Report media is served by the API.
        <img alt={`Photo submitted for ${title} in ${ticket.barangay_name}`} className="aspect-video w-full rounded-lg object-cover" onError={() => setImageFailed(true)} src={ticket.image_url} />
      ) : (
        <div aria-label="No submitted image" className="flex min-h-12 items-center justify-center rounded-lg bg-muted text-muted-foreground" role="img">
          <ImageOffIcon aria-hidden="true" className="size-4" />
        </div>
      )}
      <dl className="divide-y divide-border rounded-lg border border-border text-xs">
        {details.map(([label, value]) => (
          <div className="flex justify-between gap-3 px-2.5 py-1.5" key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className={label === "Operational Priority" ? "text-right font-mono font-medium tabular-nums" : "text-right font-medium"}>{value}</dd>
          </div>
        ))}
      </dl>
      <Button asChild className="w-full max-md:min-h-10" size="sm"><Link href={`/admin/tickets/${ticket.id}`}>View Ticket</Link></Button>
    </div>
  );
}
