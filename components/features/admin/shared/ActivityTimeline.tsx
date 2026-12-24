import type { LucideIcon } from "lucide-react";

export interface ActivityTimelineEntry {
  key: string;
  // The event kind's mark: a small caps label above the description, with its icon.
  label: string;
  icon: LucideIcon;
  ink?: string;
  timestamp: string;
  description: string;
  actor: string | null;
}

const formatWhen = (iso: string) => new Date(iso).toLocaleString();

// The approved Ticket Detail timeline, shared with Focal Intake: newest first, a compact feed with the
// time and staff name in one aligned column. Callers pass entries in any order.
export function ActivityTimeline({ entries }: { entries: ActivityTimelineEntry[] }) {
  // Oldest-first then reversed, so same-time events keep the order Ticket Detail always gave them.
  const ordered = [...entries].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()).reverse();
  return (
    <ol className="divide-y divide-border">
      {ordered.map((entry) => {
        const Icon = entry.icon;
        return (
          <li className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 gap-y-0.5 px-4 py-2.5 sm:grid-cols-[1.75rem_minmax(0,1fr)_11rem]" key={entry.key}>
            <span
              aria-hidden="true"
              className="row-span-2 flex size-7 items-center justify-center rounded-full border border-border bg-card text-muted-foreground sm:row-span-1"
              style={entry.ink ? { color: entry.ink, borderColor: entry.ink } : undefined}
            >
              <Icon className="size-3.5" />
            </span>
            <div className="min-w-0 self-center">
              <p className="text-[10px] font-bold tracking-[0.09em] text-muted-foreground uppercase">{entry.label}</p>
              <p className="text-sm wrap-break-word">{entry.description}</p>
            </div>
            <p className="col-start-2 text-xs text-muted-foreground sm:col-start-3 sm:self-center sm:text-right">
              <time className="tabular-nums" dateTime={entry.timestamp}>{formatWhen(entry.timestamp)}</time>
              {entry.actor && <span className="sm:block"><span className="sm:hidden"> · </span>{entry.actor}</span>}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
