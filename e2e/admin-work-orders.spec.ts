import { expect, test, type Browser, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { E2E_MEO_ADMIN, E2E_MDRRMO_ADMIN, E2E_SYSTEM_ADMIN, E2E_CITIZEN_ACCOUNT, type E2EAdminAccount } from "./test-credentials";
import { ensureAssessment, loginAdmin as loginAs, loginCitizen, signupCitizen } from "./helpers";

test.setTimeout(60_000);

// The step 5b fixture tickets e2e/global-setup.ts inserts (with an
// assessment), when present.
const workOrderFixtures: { assessedTicketId: number } | null = process.env.E2E_GROUPING_FIXTURES
  ? ((JSON.parse(process.env.E2E_GROUPING_FIXTURES) as { assessmentWorkOrders?: { assessedTicketId: number } })
      .assessmentWorkOrders ?? null)
  : null;

function sessionCookieHeader(cookies: { name: string; value: string }[]): Record<string, string> {
  const cookie = cookies.find((c) => c.name === "ac_admin_session");
  return cookie ? { cookie: `${cookie.name}=${cookie.value}` } : {};
}

// Disposable, test-owned ticket instead of "whichever ticket currently ranks
// first for this office" (the shared-state hazard: earlier specs create,
// resolve, and reassign tickets, so a live top-of-list query can point at a
// different ticket — or one mid-mutation — by the time a later test reads
// it). "Pothole / Road Surface Damage" always routes to MEO
// (api/src/common/utils/office.ts); the ~±550m jitter mirrors
// admin-tickets.spec.ts's createThrowawayReport (defensive only since
// manuscript revision Phase 1, step 3 — every report creates its own ticket).
async function createDisposableTicket(browser: Browser, label: string): Promise<number> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signupCitizen(page, label);
  const jitter = () => (Math.random() - 0.5) * 0.01;
  const res = await page.request.post("/api/reports", {
    multipart: {
      title: `E2E work-orders ${label} ${Date.now()}`,
      category: "Pothole / Road Surface Damage",
      citizen_severity: "Low",
      lat: String(15.0711 + jitter()),
      lng: String(120.5401 + jitter()),
      image: {
        name: "01_poblacion.jpg",
        mimeType: "image/jpeg",
        buffer: readFileSync("public/uploads/reports/01_poblacion.jpg"),
      },
    },
  });
  expect(res.ok()).toBe(true);
  const { ticketId } = (await res.json()) as { ticketId: number };
  await context.close();
  return ticketId;
}

// For MDRRMO-context tests: creates a disposable ticket (always MEO via
// Pothole / Road Surface Damage routing) and reassigns it to MDRRMO. Since
// the ticket is test-owned and disposable, no afterAll restore is needed —
// unlike borrowing a shared seeded ticket, leaving it reassigned affects
// nothing else in the suite.
//
// Batch 5: reassigns as the MEO admin, not system_admin. Batch 1 removed
// system_admin's operational ticket access entirely (OperationalStaffGuard
// now denies it on every ticket route), so the original system_admin
// session here got a 403 the moment this ran against a database that
// actually had Batch 1's guard migrated in. Only the ticket's OWNING
// office (MEO, since it was just created via Pothole routing) has
// authority to reassign it away — which is also the more accurate test of
// the real permission model.
async function createDisposableTicketForOffice(browser: Browser, office: "MEO" | "MDRRMO", label: string): Promise<number> {
  const ticketId = await createDisposableTicket(browser, label);
  if (office === "MEO") return ticketId;

  const context = await browser.newContext();
  const page = await context.newPage();
  await loginAs(page, E2E_MEO_ADMIN);
  const cookies = await context.cookies();
  const headers = { ...sessionCookieHeader(cookies), "content-type": "application/json" };
  const reassign = await context.request.post(`/api/admin/tickets/${ticketId}/reassign`, {
    headers,
    data: { toOffice: "MDRRMO", reason: "E2E: a disposable MDRRMO ticket for the work order tests." },
  });
  expect(reassign.ok()).toBe(true);
  await context.close();
  return ticketId;
}

// One shared MEO ticket and one shared MDRRMO ticket for the whole file,
// created once, instead of a fresh disposable ticket per test. Report
// submission is rate-limited per IP (RateLimitService's IP_HOURLY_BACKSTOP,
// 20/hour — a real anti-abuse control, not something to work around) as a
// backstop against exactly this shape of traffic (many accounts, same
// network, submitting in a short window); every test in this file creating
// its own citizen+report tripped it. All of this file's "New Work Order"
// dialog tests only need *a* ticket to attach new, uniquely-titled work
// orders to — not a pristine one — so sharing is safe under this repo's
// mandatory --workers=1 (no per-test DB isolation; every test here runs
// serially in one worker after this hook, same reasoning as
// admin-tickets.spec.ts's resolvedFixture module state).
let sharedMeoTicketId: number;
let sharedMdrrmoTicketId: number;

// Manuscript revision Phase 5, step 5b: a Work Order needs an Operational
// Assessment on its ticket first, recorded by the ticket's own office.
async function assessAs(browser: Browser, account: E2EAdminAccount, ticketId: number): Promise<void> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await loginAs(page, account);
  await ensureAssessment(context.request, ticketId, sessionCookieHeader(await context.cookies()));
  await context.close();
}

test.beforeAll(async ({ browser }) => {
  sharedMeoTicketId = await createDisposableTicket(browser, "shared-meo");
  sharedMdrrmoTicketId = await createDisposableTicketForOffice(browser, "MDRRMO", "shared-mdrrmo");
  await assessAs(browser, E2E_MEO_ADMIN, sharedMeoTicketId);
  await assessAs(browser, E2E_MDRRMO_ADMIN, sharedMdrrmoTicketId);
});

// `<input type="date">.fill()` is flaky in this repo's shadcn Input wrapper —
// it intermittently sets the DOM value without React observing an `input`
// event, silently no-op'ing the save. Setting the value through the native
// setter and dispatching `input`/`change` ourselves is what React actually
// listens for, so it fires reliably every time.
async function setDateInput(locator: import("@playwright/test").Locator, value: string): Promise<void> {
  await locator.evaluate((el: HTMLInputElement, val: string) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
    setter.call(el, val);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}

// Ticket Detail lists Work Orders as compact rows; the controls live in the
// Edit panel, never inline.
async function openWorkOrderEditor(page: import("@playwright/test").Page, item: import("@playwright/test").Locator) {
  await expect(item.getByRole("combobox")).toHaveCount(0);
  await expect(item.locator("input, textarea")).toHaveCount(0);
  await item.getByRole("button", { name: /^Edit work order #/ }).click();
  const editor = page.getByRole("dialog", { name: /^Work order #/ });
  await expect(editor).toBeVisible();
  return editor;
}

// On Ticket Detail, the "New work order" dialog's Assigned admin trigger
// sits above a Leaflet map (TicketLocationMap.tsx) whose leaflet-interactive
// <path> elements can intermittently intercept a plain .click() at that
// screen coordinate, even after the page has reached network idle. Opening
// the Radix Select via focus + a keyboard Enter (the same activation this
// combobox already supports for real keyboard users) never does pointer
// hit-testing at all, so it can't be intercepted by an unrelated element.
async function openAssigneePicker(dialog: import("@playwright/test").Locator): Promise<void> {
  const trigger = dialog.getByLabel("Assigned admin");
  await trigger.focus();
  await trigger.press("Enter");
}

// Batch 6 (five-role E2E reconciliation): was createWorkOrderAsSystemAdmin,
// creating via system_admin's city-wide POST access. Batch 1 of the
// five-role architecture removed that access entirely (OperationalStaffGuard
// denies system_admin on every Work Order route), so every call site here
// now authenticates as the ticket's OWNING office's own admin instead — the
// only session that legitimately can create it, and arguably a more
// faithful setup for tests whose actual point is "the *other* office is
// denied access to it" anyway.
async function createWorkOrderForOffice(
  browser: Browser,
  account: E2EAdminAccount,
  ticketId: number,
  title: string,
): Promise<{ id: number; assigned_office: string }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await loginAs(page, account);
  const cookies = await context.cookies();
  const res = await context.request.post("/api/admin/work-orders", {
    headers: { ...sessionCookieHeader(cookies), "content-type": "application/json" },
    data: { ticketId, title, notes: null, assignedAdminId: null, dueDate: null },
  });
  expect(res.ok()).toBe(true);
  const created = await res.json();
  await context.close();
  return created;
}

test("Work Orders sidebar link is visible and navigates to the list page", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  const nav = page.getByRole("navigation", { name: "Admin" });
  const link = nav.getByRole("link", { name: "Work Orders" });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/\/admin\/work-orders$/);
  await expect(page.getByRole("heading", { name: "Work Orders" })).toBeVisible();
});

// Batch 6: Work Orders' office picker was system_admin-only. Batch 1 of the
// five-role architecture removed system_admin's operational access
// entirely, so this page now denies it outright — no picker is reachable
// by any role (office admins never had one either).
test("system admin cannot reach Work Orders at all", async ({ page }) => {
  await loginAs(page, E2E_SYSTEM_ADMIN);
  await page.goto("/admin/work-orders");
  await expect(page.getByText("You don't have access to this page.")).toBeVisible();
  await expect(page.getByLabel("Office", { exact: true })).toHaveCount(0);
});

test("MEO office admin sees a fixed office badge, not a picker", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  await page.goto("/admin/work-orders");
  await expect(page.getByRole("combobox", { name: "Office" })).toHaveCount(0);
  await expect(page.getByLabel("Office", { exact: true })).toHaveText("My Office: MEO");
});

test("MDRRMO office admin sees a fixed office badge, not a picker", async ({ page }) => {
  await loginAs(page, E2E_MDRRMO_ADMIN);
  await page.goto("/admin/work-orders");
  await expect(page.getByRole("combobox", { name: "Office" })).toHaveCount(0);
  await expect(page.getByLabel("Office", { exact: true })).toHaveText("My Office: MDRRMO");
});

test("create a work order from Ticket Detail and see it in the panel", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  await page.goto(`/admin/tickets/${sharedMeoTicketId}?tab=operations`);

  const title = `E2E work order ${Date.now()}`;
  await page.getByRole("button", { name: "New Work Order" }).click();
  const dialog = page.getByRole("dialog", { name: "New work order" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create work order" }).click();
  await expect(dialog).toHaveCount(0);

  await expect(page.getByText(title)).toBeVisible();
});

test("update a work order's status from Ticket Detail", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  await page.goto(`/admin/tickets/${sharedMeoTicketId}?tab=operations`);

  const title = `E2E status update ${Date.now()}`;
  await page.getByRole("button", { name: "New Work Order" }).click();
  const dialog = page.getByRole("dialog", { name: "New work order" });
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create work order" }).click();
  await expect(dialog).toHaveCount(0);

  const item = page.locator("li", { hasText: title });
  const editor = await openWorkOrderEditor(page, item);
  await editor.getByRole("combobox", { name: /^Status for work order/ }).click();
  await page.getByRole("option", { name: "In Progress" }).click();
  await expect(editor.getByRole("combobox", { name: /^Status for work order/ })).toHaveText("In Progress");
  await expect(item.getByText("In Progress", { exact: true })).toBeVisible();
});

test("MEO office admin cannot create a work order on an MDRRMO ticket (server-side rejection)", async ({ page, request }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  const cookies = await page.context().cookies();
  const res = await request.post("/api/admin/work-orders", {
    headers: { ...sessionCookieHeader(cookies), "content-type": "application/json" },
    data: { ticketId: sharedMdrrmoTicketId, title: "Should be blocked", notes: null, assignedAdminId: null, dueDate: null },
  });
  expect(res.status()).toBe(403);
});

test("MDRRMO office admin cannot create a work order on a MEO ticket (server-side rejection)", async ({ page, request }) => {
  await loginAs(page, E2E_MDRRMO_ADMIN);
  const cookies = await page.context().cookies();
  const res = await request.post("/api/admin/work-orders", {
    headers: { ...sessionCookieHeader(cookies), "content-type": "application/json" },
    data: { ticketId: sharedMeoTicketId, title: "Should be blocked", notes: null, assignedAdminId: null, dueDate: null },
  });
  expect(res.status()).toBe(403);
});

// Batch 6: fetching "an MDRRMO admin's id" used to go through system_admin's
// unscoped directory query. Batch 1 removed that entirely — resolveOfficeScope
// now clamps ANY operational admin's ?office= to their own office regardless
// of what they ask for, and system_admin is rejected outright — so the only
// session that can legitimately list MDRRMO admins is an MDRRMO session
// itself. The negative assertion this test cares about (MEO can't assign an
// MDRRMO admin to an MEO work order) is unaffected by which session did the
// lookup.
test("assigning an admin from the other office is rejected with 400 and creates nothing", async ({ page, request }) => {
  await loginAs(page, E2E_MDRRMO_ADMIN);
  const mdrrmoCookies = await page.context().cookies();
  const directoryRes = await request.get("/api/admin/admins/directory?office=MDRRMO", {
    headers: sessionCookieHeader(mdrrmoCookies),
  });
  const [mdrrmoAdmin] = await directoryRes.json();

  await page.context().clearCookies();
  await loginAs(page, E2E_MEO_ADMIN);
  const cookies = await page.context().cookies();
  const headers = { ...sessionCookieHeader(cookies), "content-type": "application/json" };

  const title = `E2E cross-office assignee ${Date.now()}`;
  const res = await request.post("/api/admin/work-orders", {
    headers,
    data: { ticketId: sharedMeoTicketId, title, notes: null, assignedAdminId: mdrrmoAdmin.id, dueDate: null },
  });
  expect(res.status()).toBe(400);

  const listRes = await request.get(`/api/admin/work-orders?ticketId=${sharedMeoTicketId}&status=all&limit=50`, { headers });
  const listBody = await listRes.json();
  expect(listBody.workOrders.some((w: { title: string }) => w.title === title)).toBe(false);
});

// Batch 6: account creation/deactivation is genuinely system_admin's own
// job (Admin Management, unaffected by Batch 1 — SystemAdminGuard was
// never relaxed or tightened by the five-role work). Only the work-order
// creation attempt itself needed to move off system_admin, since that part
// requires the ticket's owning office (MEO).
test("assigning a deactivated admin is rejected with 400 and creates nothing", async ({ page, request }) => {
  await loginAs(page, E2E_SYSTEM_ADMIN);
  const sysAdminCookies = await page.context().cookies();
  const sysAdminHeaders = { ...sessionCookieHeader(sysAdminCookies), "content-type": "application/json" };

  // Same-office (MEO, matching sharedMeoTicketId) throwaway admin, so
  // "inactive" is the sole rejection reason — isolated from the cross-office
  // case above. e2e-prefixed email so cleanup:e2e-admins (global setup)
  // removes it automatically; no manual cleanup needed.
  const email = `e2e-inactive-wo-${Date.now()}@porac.gov.ph`;
  const createAdminRes = await request.post("/api/admin/admins", {
    headers: sysAdminHeaders,
    data: { email, password: "longenoughpassword", firstName: "Inactive", lastName: "Assignee", accountType: "PERSONNEL", isFocal: false, office: "MEO" },
  });
  expect(createAdminRes.ok()).toBe(true);
  const inactiveAdmin = await createAdminRes.json();
  const deactivateRes = await request.post(`/api/admin/admins/${inactiveAdmin.id}/deactivate`, { headers: sysAdminHeaders });
  expect(deactivateRes.ok()).toBe(true);

  await page.context().clearCookies();
  await loginAs(page, E2E_MEO_ADMIN);
  const cookies = await page.context().cookies();
  const headers = { ...sessionCookieHeader(cookies), "content-type": "application/json" };

  const title = `E2E inactive assignee ${Date.now()}`;
  const res = await request.post("/api/admin/work-orders", {
    headers,
    data: { ticketId: sharedMeoTicketId, title, notes: null, assignedAdminId: inactiveAdmin.id, dueDate: null },
  });
  expect(res.status()).toBe(400);

  const listRes = await request.get(`/api/admin/work-orders?ticketId=${sharedMeoTicketId}&status=all&limit=50`, { headers });
  const listBody = await listRes.json();
  expect(listBody.workOrders.some((w: { title: string }) => w.title === title)).toBe(false);
});

test("MEO office admin cannot read, update, or change the status of an MDRRMO work order", async ({ page, request, browser }) => {
  const created = await createWorkOrderForOffice(browser, E2E_MDRRMO_ADMIN, sharedMdrrmoTicketId, `E2E cross-office ${Date.now()}`);
  expect(created.assigned_office).toBe("MDRRMO");

  await loginAs(page, E2E_MEO_ADMIN);
  const cookies = await page.context().cookies();
  const headers = { ...sessionCookieHeader(cookies), "content-type": "application/json" };

  const getRes = await request.get(`/api/admin/work-orders/${created.id}`, { headers });
  expect(getRes.status()).toBe(403);

  const patchRes = await request.patch(`/api/admin/work-orders/${created.id}`, { headers, data: { title: "Hijacked" } });
  expect(patchRes.status()).toBe(403);

  const statusRes = await request.post(`/api/admin/work-orders/${created.id}/status`, { headers, data: { status: "in_progress" } });
  expect(statusRes.status()).toBe(403);

  // The list endpoint clamps rather than rejecting — it must not leak the
  // MDRRMO row even when the office param explicitly asks for MDRRMO.
  const listRes = await request.get("/api/admin/work-orders?office=MDRRMO&limit=50", { headers });
  const listBody = await listRes.json();
  expect(listBody.workOrders.every((w: { assigned_office: string }) => w.assigned_office === "MEO")).toBe(true);
});

test("MDRRMO office admin cannot reach a MEO work order either (both offices are enforced, not just one)", async ({ page, request, browser }) => {
  const created = await createWorkOrderForOffice(browser, E2E_MEO_ADMIN, sharedMeoTicketId, `E2E cross-office ${Date.now()}`);
  expect(created.assigned_office).toBe("MEO");

  await loginAs(page, E2E_MDRRMO_ADMIN);
  const cookies = await page.context().cookies();
  const headers = { ...sessionCookieHeader(cookies), "content-type": "application/json" };

  const getRes = await request.get(`/api/admin/work-orders/${created.id}`, { headers });
  expect(getRes.status()).toBe(403);
});

// Batch 6: system_admin acting on any office's work orders was exactly the
// city-wide operational bypass Batch 1 of the five-role architecture
// removed. There is no "act on work orders from any office" capability
// left for any role to test — office admins are strictly own-office
// (already covered by the cross-office 403 tests above), so this is now a
// denial test instead.
test("system admin cannot create or act on a work order in any office", async ({ page, request }) => {
  await loginAs(page, E2E_SYSTEM_ADMIN);
  const cookies = await page.context().cookies();
  const headers = { ...sessionCookieHeader(cookies), "content-type": "application/json" };

  const createRes = await request.post("/api/admin/work-orders", {
    headers,
    data: { ticketId: sharedMdrrmoTicketId, title: `E2E sysadmin ${Date.now()}`, notes: null, assignedAdminId: null, dueDate: null },
  });
  expect(createRes.status()).toBe(403);

  const listRes = await request.get("/api/admin/work-orders?status=all&limit=1", { headers });
  expect(listRes.status()).toBe(403);
});

// Batch 6: work-order creation/status-change must now come from the
// ticket's owning office (MEO), not system_admin — but the audit trail
// this test verifies is still exclusively MIS's own Activity Log
// (SystemAdminGuard, untouched by the five-role work), so that half stays
// on a system_admin session.
test("audit events are written for work order creation and status changes", async ({ page, request }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  const meoCookies = await page.context().cookies();
  const meoHeaders = { ...sessionCookieHeader(meoCookies), "content-type": "application/json" };

  const title = `E2E audit ${Date.now()}`;
  const createRes = await request.post("/api/admin/work-orders", {
    headers: meoHeaders,
    data: { ticketId: sharedMeoTicketId, title, notes: null, assignedAdminId: null, dueDate: null },
  });
  const created = await createRes.json();
  // Cancelling needs a reason since step 5b.
  const cancelRes = await request.post(`/api/admin/work-orders/${created.id}/cancel`, {
    headers: meoHeaders,
    data: { reason: "E2E: audit check" },
  });
  expect(cancelRes.ok()).toBe(true);

  await page.context().clearCookies();
  await loginAs(page, E2E_SYSTEM_ADMIN);
  const cookies = await page.context().cookies();
  const headers = { ...sessionCookieHeader(cookies), "content-type": "application/json" };

  const auditRes = await request.get(`/api/admin/activity-log?targetType=work_order&targetId=${created.id}&limit=50`, { headers });
  const auditBody = await auditRes.json();
  expect(auditBody.events.every((e: { target_label: string }) => e.target_label === `Work order #${created.id}`)).toBe(true);
  expect(JSON.stringify(auditBody)).not.toContain("E2E: audit check");
  const actionTypes = auditBody.events
    .filter((e: { target_id: number }) => e.target_id === created.id)
    .map((e: { action: string }) => e.action);
  expect(actionTypes).toEqual(expect.arrayContaining(["work_order_created", "work_order_cancelled"]));
});

test("citizens have no access to work-order routes or data", async ({ request }) => {
  const list = await request.get("/api/admin/work-orders");
  expect(list.status()).toBe(401);
  const create = await request.post("/api/admin/work-orders", {
    data: { ticketId: 1, title: "Should be blocked", notes: null, assignedAdminId: null, dueDate: null },
  });
  expect(create.status()).toBe(401);
});

test("mobile viewport renders the work orders card list, not the desktop table", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginAs(page, E2E_MEO_ADMIN);
  await page.goto("/admin/work-orders");
  await expect(page.getByRole("heading", { name: "Work Orders" })).toBeVisible();
  await expect(page.getByRole("table")).toBeHidden();
});

// --- Office-scoped admin directory / assigned admin picker ---------------

test("the assigned admin picker appears in the create work order dialog with an Unassigned option", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  await page.goto(`/admin/tickets/${sharedMeoTicketId}?tab=operations`);
  // See the comment on the MDRRMO assignee-picker test below — Ticket
  // Detail's Leaflet map needs to settle before the dialog opens, or its
  // interactive polygon can intercept a click meant for the dialog.
  await page.waitForLoadState("networkidle");

  await page.getByRole("button", { name: "New Work Order" }).click();
  const dialog = page.getByRole("dialog", { name: "New work order" });
  await expect(dialog.getByLabel("Assigned admin")).toBeVisible();
  await openAssigneePicker(dialog);
  await expect(page.getByRole("option", { name: "Unassigned / Office-wide" })).toBeVisible();
});

test("MEO office admin's assignee picker only offers MEO admins", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  await page.goto(`/admin/tickets/${sharedMeoTicketId}?tab=operations`);

  await page.getByRole("button", { name: "New Work Order" }).click();
  const dialog = page.getByRole("dialog", { name: "New work order" });
  await dialog.getByLabel("Assigned admin").click();
  // The seeded MEO supervisor must appear; the seeded MDRRMO one must not.
  await expect(page.getByRole("option", { name: "MEO Supervisor" })).toBeVisible();
  await expect(page.getByRole("option", { name: "MDRRMO Supervisor" })).toHaveCount(0);
});

test("MDRRMO office admin's assignee picker only offers MDRRMO admins", async ({ page }) => {
  // Seed data never includes a real MDRRMO ticket (seed-diverse-reports.ts
  // assigns everything to MEO) — reuses this file's own disposable MDRRMO
  // ticket instead, so nothing shared is mutated.
  await loginAs(page, E2E_MDRRMO_ADMIN);
  await page.goto(`/admin/tickets/${sharedMdrrmoTicketId}?tab=operations`);
  // Ticket Detail renders a Leaflet map (barangay boundary polygon + location
  // pin, TicketLocationMap.tsx) whose leaflet-interactive <path>
  // elements sit underneath the dialog. Waiting for network idle alone isn't
  // enough to stop them intermittently intercepting a pointer click on the
  // assignee trigger, so that click goes through openAssigneePicker (focus +
  // keyboard Enter, which activates the trigger without any pointer
  // hit-testing at all — see its definition above).
  await page.waitForLoadState("networkidle");

  await page.getByRole("button", { name: "New Work Order" }).click();
  const dialog = page.getByRole("dialog", { name: "New work order" });
  await openAssigneePicker(dialog);
  await expect(page.getByRole("option", { name: "MDRRMO Supervisor" })).toBeVisible();
  await expect(page.getByRole("option", { name: "MEO Supervisor" })).toHaveCount(0);
});

// Batch 6: removed — this tested the standalone "New Work Order" dialog's
// office picker as system_admin, a control that only ever rendered for
// system_admin's city-wide Work Orders view. Batch 1 of the five-role
// architecture removed that access entirely (already covered by "system
// admin cannot reach Work Orders at all" above), so the office-picker/
// assignee-refiltering behavior this exercised is no longer reachable by
// any role — office admins create work orders within their own office
// implicitly, with no office picker in the dialog at all.

test("creating a work order Unassigned / Office-wide leaves it unassigned, and the assignee appears once picked", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  await page.goto(`/admin/tickets/${sharedMeoTicketId}?tab=operations`);

  const title = `E2E assignee ${Date.now()}`;
  await page.getByRole("button", { name: "New Work Order" }).click();
  const dialog = page.getByRole("dialog", { name: "New work order" });
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create work order" }).click();
  await expect(dialog).toHaveCount(0);

  const item = page.locator("li", { hasText: title });
  await expect(item.getByText("Unassigned", { exact: true })).toBeVisible();
  const editor = await openWorkOrderEditor(page, item);
  const assigneeSelect = editor.getByRole("combobox", { name: /^Assigned admin for work order/ });
  await expect(assigneeSelect).toHaveText("Unassigned / Office-wide");

  // Ticket Detail Work Orders panel edit: pick a real assignee.
  await assigneeSelect.click();
  await page.getByRole("option", { name: "MEO Supervisor" }).click();
  await expect(assigneeSelect).toHaveText("MEO Supervisor");
  await expect(item.getByText("MEO Supervisor", { exact: true })).toBeVisible();

  // Also shows up on the standalone Work Orders list (default desktop
  // viewport here, so the table — not the mobile card list — is visible).
  await page.goto("/admin/work-orders");
  const row = page.getByRole("row").filter({ hasText: title });
  await expect(row.getByText("MEO Supervisor")).toBeVisible();
});

test("citizens cannot reach the admin directory endpoint", async ({ request }) => {
  const res = await request.get("/api/admin/admins/directory");
  expect(res.status()).toBe(401);
});

// --- Work order follow-up improvements: due dates + notes ----------------

test("set, see overdue styling for, and clear a work order's due date from Ticket Detail", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  await page.goto(`/admin/tickets/${sharedMeoTicketId}?tab=operations`);

  const title = `E2E due date ${Date.now()}`;
  await page.getByRole("button", { name: "New Work Order" }).click();
  const dialog = page.getByRole("dialog", { name: "New work order" });
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create work order" }).click();
  await expect(dialog).toHaveCount(0);

  const item = page.locator("li", { hasText: title });
  const editor = await openWorkOrderEditor(page, item);
  const dueDateInput = editor.getByRole("textbox", { name: /^Due date for work order/ });

  // A past date should render the overdue indicator.
  await setDateInput(dueDateInput, "2020-01-01");
  await expect(editor.getByText("Overdue")).toBeVisible();
  await expect(item.getByText("Overdue")).toBeVisible();

  // Clearing removes the due date and the overdue indicator with it.
  await editor.getByRole("button", { name: /^Clear due date for work order/ }).click();
  await expect(editor.getByText("Overdue")).toHaveCount(0);
  await expect(item.getByText("Overdue")).toHaveCount(0);
  await expect(dueDateInput).toHaveValue("");
});

test("update and clear a work order's due date from the standalone Work Orders list", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  await page.goto(`/admin/tickets/${sharedMeoTicketId}?tab=operations`);

  const title = `E2E list due date ${Date.now()}`;
  await page.getByRole("button", { name: "New Work Order" }).click();
  const dialog = page.getByRole("dialog", { name: "New work order" });
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create work order" }).click();
  await expect(dialog).toHaveCount(0);

  await page.goto("/admin/work-orders");
  const row = page.getByRole("row").filter({ hasText: title });
  const edit = row.getByRole("button", { name: /^Edit work order #/ });
  await expect(row.getByRole("textbox", { name: /^Due date for work order/ })).toHaveCount(0);
  await edit.click();
  const editor = page.getByRole("dialog", { name: /^Work order #/ });
  const dueDateInput = editor.getByRole("textbox", { name: /^Due date for work order/ });
  await setDateInput(dueDateInput, "2099-12-31");
  await expect(dueDateInput).toHaveValue("2099-12-31");

  await editor.getByRole("button", { name: /^Clear due date for work order/ }).click();
  await expect(dueDateInput).toHaveValue("");
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(edit).toBeFocused();
  await expect(row.getByText("No due date", { exact: true })).toBeVisible();
});

test("internal progress notes save on blur and on closing the panel", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  await page.goto(`/admin/tickets/${sharedMeoTicketId}?tab=operations`);

  const title = `E2E notes ${Date.now()}`;
  await page.getByRole("button", { name: "New Work Order" }).click();
  const dialog = page.getByRole("dialog", { name: "New work order" });
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create work order" }).click();
  await expect(dialog).toHaveCount(0);

  const item = page.locator("li", { hasText: title });
  const editor = await openWorkOrderEditor(page, item);
  const notesField = editor.getByRole("textbox", { name: /^Notes for work order/ });
  const patches: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "PATCH" && /\/api\/admin\/work-orders\/\d+$/.test(r.url())) patches.push(r.postData() ?? "");
  });

  // Typing sends nothing; leaving the field saves once.
  await notesField.fill("Crew dispatched, drainage cleared halfway.");
  expect(patches).toHaveLength(0);
  await notesField.blur();
  await expect(editor.getByText("Saved", { exact: true })).toBeVisible();
  expect(patches).toHaveLength(1);
  await expect(item.getByText("Crew dispatched, drainage cleared halfway.")).toBeVisible();

  // Closing the panel straight after an edit saves it before the panel goes.
  await notesField.fill("Drainage fully cleared.");
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
  expect(patches).toHaveLength(2);
  await expect(item.getByText("Drainage fully cleared.")).toBeVisible();

  await page.reload();
  await expect(page.locator("li", { hasText: title }).getByText("Drainage fully cleared.")).toBeVisible();
});

// Batch 6: creating this work order used to go through system_admin,
// unscoped to whichever office the citizen's own ticket happened to be
// routed to. Batch 1 removed that access entirely, and unlike the other
// fixtures in this file, this test deliberately uses a real citizen's
// actual report/ticket rather than the fixed shared MEO/MDRRMO tickets — so
// its office isn't known in advance. Using the report's own
// `assigned_office` field to pick the matching operational admin keeps the
// test's real intent (a citizen's own data, not a disposable fixture)
// while working under a session that can legitimately create the order.
test("work order notes never appear on the citizen's report tracking page", async ({ page, request, browser }) => {
  const citizenContext = await browser.newContext();
  const citizenPage = await citizenContext.newPage();
  await loginCitizen(citizenPage, E2E_CITIZEN_ACCOUNT);
  const reports = await citizenPage.evaluate(async () => {
    const res = await fetch("/api/reports/mine");
    return (await res.json()) as { id: number; ticket_id: number; status: string; assigned_office: "MEO" | "MDRRMO" }[];
  });
  // Step 5b: no new Work Order on a Rejected ticket, so an active one —
  // preferably citizen1's report on the step 5b fixture ticket, which
  // already has an assessment.
  const active = reports.filter((r) => ["Reported", "Under Review", "In Progress"].includes(r.status));
  test.skip(active.length === 0, "citizen1 has no active reports — run `pnpm --prefix api seed:diverse-reports` first");
  const report = active.find((r) => r.ticket_id === workOrderFixtures?.assessedTicketId) ?? active[0];
  const officeAdmin = report.assigned_office === "MEO" ? E2E_MEO_ADMIN : E2E_MDRRMO_ADMIN;

  await loginAs(page, officeAdmin);
  const cookies = await page.context().cookies();
  await ensureAssessment(request, report.ticket_id, sessionCookieHeader(cookies));
  const createRes = await request.post("/api/admin/work-orders", {
    headers: { ...sessionCookieHeader(cookies), "content-type": "application/json" },
    data: {
      ticketId: report.ticket_id,
      title: `E2E citizen leak check ${Date.now()}`,
      notes: "SECRET-INTERNAL-NOTE-SHOULD-NEVER-LEAK",
      assignedAdminId: null,
      dueDate: null,
    },
  });
  expect(createRes.ok()).toBe(true);

  await citizenPage.goto(`/dashboard/reports/${report.id}`);
  const bodyText = await citizenPage.locator("body").innerText();
  expect(bodyText).not.toContain("SECRET-INTERNAL-NOTE-SHOULD-NEVER-LEAK");
  await citizenContext.close();
});

// Manuscript revision Phase 1, step 6a removed the Hazard Urgency row
// ("High-Urgency Open Work"), leaving three.
test("Needs Attention section on the admin dashboard is office-scoped and shows exactly the three intended rows", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  await page.goto("/admin");
  const section = page.getByRole("region", { name: "Needs attention" });
  await expect(section).toBeVisible();
  await expect(section.getByText("Overdue Work", { exact: true })).toBeVisible();
  await expect(section.getByText("Due Today", { exact: true })).toBeVisible();
  await expect(section.getByText("Flagged Reports Pending", { exact: true })).toBeVisible();
  await expect(section.getByText("High-Urgency Open Work", { exact: true })).toHaveCount(0);
  // Exactly these three rows — no more, no fewer. Each row's top-level text
  // is its own flex row div (a direct child of the inset rows panel),
  // matching the flat hairline-row layout in NeedsAttention.tsx.
  await expect(section.getByTestId("needs-attention-rows").locator("> *")).toHaveCount(3);
});

// Batch 6: "Needs Attention" is part of the operational Dashboard, which
// Batch 1 of the five-role architecture removed system_admin's access to
// entirely — /admin redirects it to /admin/admins server-side before this
// section (or any Dashboard content) ever renders.
test("system admin never sees the operational Dashboard, including Needs Attention", async ({ page }) => {
  await loginAs(page, E2E_SYSTEM_ADMIN);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/admins$/);
  await expect(page.getByRole("region", { name: "Needs attention" })).toHaveCount(0);
});

// --- "My Assignments" personal quick filter -------------------------------

async function currentAdminId(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const res = await fetch("/api/auth/me");
    const body = await res.json();
    return body.admin.adminId as number;
  });
}

test("My Assignments filter appears on Work Orders and toggles the URL", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  await page.goto("/admin/work-orders");
  await page.waitForLoadState("networkidle");
  const toggle = page.getByRole("button", { name: "My Assignments" });
  await expect(toggle).toBeVisible();

  await toggle.click();
  await expect(page).toHaveURL(/[?&]assignedAdminId=me(&|$)/);
  await expect(page.getByText("Showing only work assigned to you")).toBeVisible();

  // Clearing restores the broader list and drops the param from the URL.
  await toggle.click();
  await expect(page).not.toHaveURL(/assignedAdminId=me/);
  await expect(page.getByText("Showing only work assigned to you")).toHaveCount(0);
});

test("enabling My Assignments filters the list to only the current admin's assigned work orders", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  const myId = await currentAdminId(page);

  const mineTitle = `E2E my-assignments mine ${Date.now()}`;
  const notMineTitle = `E2E my-assignments other ${Date.now()}`;
  await page.goto(`/admin/tickets/${sharedMeoTicketId}?tab=operations`);
  // See the comment on the MDRRMO assignee-picker test above — Ticket
  // Detail's Leaflet map needs to settle before the dialog opens, or its
  // interactive polygon can intercept a click meant for the dialog.
  await page.waitForLoadState("networkidle");

  await page.getByRole("button", { name: "New Work Order" }).click();
  let dialog = page.getByRole("dialog", { name: "New work order" });
  await dialog.getByLabel("Title").fill(mineTitle);
  await openAssigneePicker(dialog);
  await page.getByRole("option", { name: "MEO Supervisor" }).click();
  await dialog.getByRole("button", { name: "Create work order" }).click();
  await expect(dialog).toHaveCount(0);

  await page.getByRole("button", { name: "New Work Order" }).click();
  dialog = page.getByRole("dialog", { name: "New work order" });
  await dialog.getByLabel("Title").fill(notMineTitle);
  await dialog.getByRole("button", { name: "Create work order" }).click();
  await expect(dialog).toHaveCount(0);

  await page.goto("/admin/work-orders?status=all");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "My Assignments" }).click();

  // "MEO Supervisor" is the admin the E2E_MEO_ADMIN session logs in as, so
  // myId identifies that same account — the assigned work order must show,
  // the unassigned one must not. .first() because the same row renders in
  // both the desktop table and the CSS-hidden (not DOM-removed) mobile card
  // list — same duplicate-match reason as this file's other "In Progress"
  // .first() usage above.
  await expect(page.getByText(mineTitle).first()).toBeVisible();
  await expect(page.getByText(notMineTitle)).toHaveCount(0);
  expect(myId).toBeGreaterThan(0);
});

test("clearing My Assignments restores the broader work order list", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  const title = `E2E my-assignments clear ${Date.now()}`;
  await page.goto(`/admin/tickets/${sharedMeoTicketId}?tab=operations`);
  // See the comment on the MDRRMO assignee-picker test above — Ticket
  // Detail's Leaflet map needs to settle before the dialog opens, or its
  // interactive polygon can intercept a click meant for the dialog.
  await page.waitForLoadState("networkidle");

  await page.getByRole("button", { name: "New Work Order" }).click();
  const dialog = page.getByRole("dialog", { name: "New work order" });
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create work order" }).click();
  await expect(dialog).toHaveCount(0);

  await page.goto("/admin/work-orders?status=all");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "My Assignments" }).click();
  await expect(page.getByText(title)).toHaveCount(0);

  await page.getByRole("button", { name: "My Assignments" }).click();
  await expect(page.getByText(title).first()).toBeVisible();
});

test("My Assignments preserves office scoping for MEO/MDRRMO admins", async ({ page, browser }) => {
  const created = await createWorkOrderForOffice(browser, E2E_MDRRMO_ADMIN, sharedMdrrmoTicketId, `E2E my-assignments scope ${Date.now()}`);
  expect(created.assigned_office).toBe("MDRRMO");

  await loginAs(page, E2E_MEO_ADMIN);
  const cookies = await page.context().cookies();
  const headers = { ...sessionCookieHeader(cookies) };

  // A hand-crafted request combining assignedAdminId=me with an explicit
  // ?office=MDRRMO must still clamp to MEO — the office scope in
  // resolveOfficeScope runs independently of the assignedAdminId filter.
  const res = await page.request.get("/api/admin/work-orders?assignedAdminId=me&office=MDRRMO&status=all&limit=50", { headers });
  expect(res.ok()).toBe(true);
  const body = await res.json();
  expect(body.workOrders.every((w: { assigned_office: string }) => w.assigned_office === "MEO")).toBe(true);
});

// Batch 6: removed — "system admin's My Assignments" required visiting
// /admin/work-orders, which Batch 1 of the five-role architecture made
// unreachable for system_admin entirely (already covered by "system admin
// cannot reach Work Orders at all" above). The underlying `assignedAdminId=me`
// resolves-from-session behavior it checked is still covered for real
// operational users by "My Assignments preserves office scoping for
// MEO/MDRRMO admins" above.
