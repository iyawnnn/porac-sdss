import assert from "node:assert/strict";
import test from "node:test";
import { focalNextStep } from "./focal-next-step";

const base = { ticketStatus: "Reported", acknowledgedAt: null as string | null, needsScreening: true, mergedIntoTicketId: null as number | null };

test("next step follows acknowledgment and screening independently", () => {
  assert.equal(focalNextStep(base).label, "Acknowledge / Screen");
  assert.equal(focalNextStep({ ...base, needsScreening: false }).label, "Acknowledge");
  assert.equal(focalNextStep({ ...base, acknowledgedAt: "2026-12-01" }).label, "Screen");
  assert.equal(focalNextStep({ ...base, acknowledgedAt: "2026-12-01", needsScreening: false }).label, "Intake complete");
});

test("closed and merged tickets ask for nothing", () => {
  assert.equal(focalNextStep({ ...base, ticketStatus: "Resolved", needsScreening: false }).label, "Resolved");
  assert.equal(focalNextStep({ ...base, ticketStatus: "Rejected", needsScreening: false }).label, "Rejected");
  assert.deepEqual(focalNextStep({ ...base, needsScreening: false, mergedIntoTicketId: 9 }), { kind: "merged", label: "Merged", intoTicketId: 9 });
});
