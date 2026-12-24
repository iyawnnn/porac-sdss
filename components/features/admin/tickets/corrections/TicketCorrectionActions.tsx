"use client";

import { useState } from "react";
import { ChevronDownIcon, MapPinIcon, PencilIcon, TagIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { CorrectionAvailability } from "@/lib/types/admin-ticket-corrections";
import { CorrectCategoryDialog } from "./CorrectCategoryDialog";
import { CorrectLocationDialog } from "./CorrectLocationDialog";

// "Correct category…" and "Correct location…" (manuscript revision Phase 3,
// step 3e) on Ticket Detail and Focal Intake Detail. When this viewer may
// not correct the ticket, both are disabled with the server's reason as a
// tooltip. Ticket Detail groups both in one "Correct details" menu (`menu`);
// Focal Intake shows both buttons together.
export function TicketCorrectionActions({
  availability,
  afterMove,
  fields = ["category", "location"],
  size = "sm",
  menu = false,
}: {
  availability: CorrectionAvailability;
  afterMove: "leave" | "refresh";
  fields?: ("category" | "location")[];
  size?: "sm" | "xs";
  menu?: boolean;
}) {
  const [dialog, setDialog] = useState<"category" | "location" | null>(null);
  const { blocked } = availability;
  const withCategory = fields.includes("category");
  const withLocation = fields.includes("location");

  return (
    <div className="flex flex-wrap gap-2">
      {menu ? (
        blocked === null ? (
          // Not modal: a modal menu closing as the dialog opens would fight it over focus.
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button className="max-md:min-h-10" size="sm" variant="outline">
                <PencilIcon aria-hidden="true" />
                Correct details
                <ChevronDownIcon aria-hidden="true" className="text-muted-foreground" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-48">
              {withCategory && (
                <DropdownMenuItem onSelect={() => setDialog("category")}>
                  <TagIcon aria-hidden="true" />
                  Correct category…
                </DropdownMenuItem>
              )}
              {withLocation && (
                <DropdownMenuItem onSelect={() => setDialog("location")}>
                  <MapPinIcon aria-hidden="true" />
                  Correct location…
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <ActionButton blocked={blocked} label="Correct details" onClick={() => {}} size={size} />
        )
      ) : (
        <>
      {withCategory && <ActionButton blocked={blocked} label="Correct category…" onClick={() => setDialog("category")} size={size} />}
      {withLocation && <ActionButton blocked={blocked} label="Correct location…" onClick={() => setDialog("location")} size={size} />}
        </>
      )}
      {blocked === null && (
        <>
          {withCategory && <CorrectCategoryDialog
            afterMove={afterMove}
            availability={availability}
            onOpenChange={(open) => setDialog(open ? "category" : null)}
            open={dialog === "category"}
          />}
          {withLocation && <CorrectLocationDialog
            availability={availability}
            onOpenChange={(open) => setDialog(open ? "location" : null)}
            open={dialog === "location"}
          />}
        </>
      )}
    </div>
  );
}

function ActionButton({ label, blocked, onClick, size }: { label: string; blocked: string | null; onClick: () => void; size: "sm" | "xs" }) {
  const sizing = size === "xs" ? "h-7 px-2 text-xs" : undefined;
  if (blocked === null) {
    return (
      <Button className={sizing} onClick={onClick} size="sm" variant="outline">
        {label}
      </Button>
    );
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* A disabled button gets no pointer events, so the span carries the tooltip. */}
        <span aria-label={`${label.replace("…", "")} unavailable: ${blocked}`} className="inline-flex" tabIndex={0}>
          <Button className={`pointer-events-none ${sizing ?? ""}`} disabled size="sm" variant="outline">
            {label}
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{blocked}</TooltipContent>
    </Tooltip>
  );
}
