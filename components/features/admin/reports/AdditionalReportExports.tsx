"use client";

import { useState } from "react";
import { DownloadIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ExportDownload } from "../shared/ExportDownload";
import { TICKET_CATEGORIES, TICKET_STATUSES } from "@/lib/types/admin-ticket-constants";

function DatedExport({ kind, title, description, dateLabel }: {
  kind: string; title: string; description: string; dateLabel: string;
}) {
  const [status, setStatus] = useState("all");
  const [category, setCategory] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const params = new URLSearchParams({ status });
  if (category !== "all") params.set("category", category);
  if (from) params.set("dateFrom", from);
  if (to) params.set("dateTo", to);
  return (
    <Card className="min-w-0 gap-0 py-0">
      <h2 className="flex min-h-12 items-center border-b border-border px-4 text-sm font-medium">{title}</h2>
      <div className="flex flex-1 flex-col gap-3 px-4 py-3 [&>span:last-child]:mt-auto">
        <p className="text-sm text-muted-foreground">{description}</p>
        <div className="grid gap-3 sm:grid-cols-2 md:max-xl:grid-cols-1">
          <div className="min-w-0 space-y-1">
            <label className="block text-xs font-medium" htmlFor={`${kind}-status`}>Ticket status</label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="h-9 w-full min-w-0 max-md:min-h-10" id={`${kind}-status`} aria-label={`${title} status`}><SelectValue /></SelectTrigger>
              <SelectContent><SelectGroup>
                <SelectItem value="all">All statuses</SelectItem><SelectItem value="active">Active / Open</SelectItem>
                {TICKET_STATUSES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectGroup></SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-1">
            <label className="block text-xs font-medium" htmlFor={`${kind}-category`}>Category</label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger className="h-9 w-full min-w-0 max-md:min-h-10" id={`${kind}-category`} aria-label={`${title} category`}><SelectValue /></SelectTrigger>
              <SelectContent><SelectGroup><SelectItem value="all">All categories</SelectItem>
                {TICKET_CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectGroup></SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0 space-y-1">
            <label className="block text-xs font-medium" htmlFor={`${kind}-from`}>{dateLabel} from (Manila)</label>
            <Input className="h-9 w-full max-md:h-10" id={`${kind}-from`} type="date" value={from} onChange={e => setFrom(e.target.value)} />
          </div>
          <div className="min-w-0 space-y-1">
            <label className="block text-xs font-medium" htmlFor={`${kind}-to`}>{dateLabel} to (Manila)</label>
            <Input className="h-9 w-full max-md:h-10" id={`${kind}-to`} type="date" value={to} onChange={e => setTo(e.target.value)} />
          </div>
        </div>
        <ExportDownload className="self-start max-md:min-h-10" href={`/api/admin/reports/${kind}.csv?${params}`}>
          <DownloadIcon data-icon="inline-start" />Export {title} CSV
        </ExportDownload>
      </div>
    </Card>
  );
}

export function AdditionalReportExports() {
  const [top, setTop] = useState("20");
  return (
    <div className="grid gap-4 md:grid-cols-2 print:hidden">
      <DatedExport kind="submitted-reports" title="Submitted Reports" dateLabel="Submitted" description="Report references and structured evidence signals for your office. Citizen identity and content are excluded." />
      <DatedExport kind="operational-assessments" title="Operational Assessments" dateLabel="Assessed" description="Your office's assessed tickets, including assessment text and Work Order counts." />
      <Card className="min-w-0 gap-0 py-0 md:col-span-2">
        <h2 className="flex min-h-12 items-center border-b border-border px-4 text-sm font-medium">Priority Incidents</h2>
        <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start sm:gap-6">
          <p className="min-w-0 flex-1 text-sm text-muted-foreground">Active tickets in your office, ordered by Operational Priority. Ties show the oldest tickets first.</p>
          <div className="space-y-1">
            <label className="block text-xs font-medium" htmlFor="priority-export-top">Top N</label>
            <Input className="h-9 w-28 max-md:h-10" id="priority-export-top" type="number" min={1} max={200} step={1} value={top} onChange={e => setTop(e.target.value)} aria-describedby="priority-export-help" />
            <p id="priority-export-help" className="text-xs text-muted-foreground">Choose 1 to 200 active tickets.</p>
          </div>
          <ExportDownload className="self-start max-md:min-h-10 sm:mt-5" href={`/api/admin/reports/priority-incidents.csv?${new URLSearchParams({ top })}`}>
            <DownloadIcon data-icon="inline-start" />Export Priority Incidents CSV
          </ExportDownload>
        </div>
      </Card>
    </div>
  );
}
