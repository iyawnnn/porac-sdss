// What a report still needs from Focal, from stored state only. Acknowledgment and screening are
// independent, so both can be pending; a closed or merged ticket asks for neither. "Intake
// complete" (Focal's steps are done) is deliberately distinct from the ticket being Resolved.
export type FocalNextStep =
  | { kind: "todo"; label: "Acknowledge" | "Screen" | "Acknowledge / Screen" }
  | { kind: "complete"; label: "Intake complete" }
  | { kind: "closed"; label: "Resolved" | "Rejected" }
  | { kind: "merged"; label: "Merged"; intoTicketId: number };

export function focalNextStep(row: {
  ticketStatus: string;
  acknowledgedAt: string | null;
  needsScreening: boolean;
  mergedIntoTicketId: number | null;
}): FocalNextStep {
  if (row.mergedIntoTicketId !== null) return { kind: "merged", label: "Merged", intoTicketId: row.mergedIntoTicketId };
  if (row.ticketStatus === "Resolved" || row.ticketStatus === "Rejected") return { kind: "closed", label: row.ticketStatus };
  const ack = row.acknowledgedAt === null;
  // needsScreening is the API's own rule: unscreened, on an active ticket that was not merged away.
  if (ack && row.needsScreening) return { kind: "todo", label: "Acknowledge / Screen" };
  if (ack) return { kind: "todo", label: "Acknowledge" };
  if (row.needsScreening) return { kind: "todo", label: "Screen" };
  return { kind: "complete", label: "Intake complete" };
}
