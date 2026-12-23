import { expect, type APIRequestContext, type Locator, type Page } from "@playwright/test";

// Shared by every spec that needs an authenticated session — replaces the
// ~7 near-identical inline loginAdmin/loginCitizen copies that used to be
// duplicated per spec file.
//
// The dev-mode two-process setup (Next.js dev server + NestJS API, both on
// localhost) occasionally drops a request with a network-level failure
// (ECONNREFUSED) under the connection churn a full --workers=1 suite run
// produces — this is infrastructure flakiness, not an auth/rate-limit
// behavior, and AdminLoginForm/LoginForm now surface it as a visible,
// retryable error instead of hanging forever (see their `catch` blocks).
// Retrying here only when that specific error text is showing is the
// second line of defense: a genuine credential/authorization failure shows
// a *different* error and is never retried, so this can't mask an RBAC
// regression — it only re-submits after a proven-transient connection blip.
const TRANSIENT_LOGIN_ERROR = "Could not reach the server. Please try again.";
// 25s, not the original 15s: page snapshots captured from real full-suite
// failures showed the submit button still reading "Signing in…" (fetch
// genuinely still in flight, not rejected) at the 15s mark under sustained
// --workers=1 load — this is evidenced, specific tuning for one network
// wait, not a blanket/global timeout increase.
const NAV_TIMEOUT = 25_000;
const MAX_ATTEMPTS = 3;

async function submitWithRetry(
  page: Page,
  submitButtonName: string,
  expectedUrl: RegExp,
): Promise<void> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    await page.getByRole("button", { name: submitButtonName }).click();
    try {
      await page.waitForURL(expectedUrl, { timeout: NAV_TIMEOUT });
      return;
    } catch (err) {
      const isTransient = await page
        .getByText(TRANSIENT_LOGIN_ERROR)
        .isVisible()
        .catch(() => false);
      if (!isTransient || attempt === MAX_ATTEMPTS) throw err;
      // Transient connection blip and attempts remain — the form fields
      // are untouched by the error path, so re-clicking submit is enough.
    }
  }
}

// app/error.tsx and app/admin/error.tsx now catch the throw this used to be
// the only mitigation for (an unhandled throw in app/admin/layout.tsx's
// unguarded getAdminSessionFromApi() call, from the same dev-only
// ECONNREFUSED blip lib/api-client.ts already documents and retries for).
// This helper stays as defense-in-depth: it also absorbs mid-run connection
// churn between navigations, which a mount-time error boundary doesn't
// cover, and a spec that navigated at exactly the wrong moment would
// otherwise fail on a missing element rather than on anything it was
// actually testing.
//
// Reloading is exactly what that screen's own Reload button does, and it
// only fires while that screen is showing — a genuine 401/403/404, a wrong
// page, or a real regression is never retried. The caller's own assertion
// still has to pass afterwards, so a persistently broken page still fails,
// just two reloads later.
//
// The regex avoids hard-coding the typographic apostrophe in "couldn’t".
const SERVER_ERROR_HEADING = /This page could.{0,3}t load/;
const MAX_RELOADS = 2;

export async function settleAdminPage(page: Page, ready: Locator): Promise<void> {
  const errorScreen = page.getByRole("heading", { name: SERVER_ERROR_HEADING });
  for (let attempt = 0; attempt <= MAX_RELOADS; attempt++) {
    try {
      // Whichever actually renders resolves this — no polling, no sleep, and
      // no race against a page that is still streaming.
      await expect(ready.or(errorScreen).first()).toBeVisible();
    } catch {
      return; // neither appeared; let the caller's assertion report it clearly
    }
    if (!(await errorScreen.isVisible())) return;
    if (attempt === MAX_RELOADS) return; // give up, caller reports the failure
    await page.reload({ waitUntil: "domcontentloaded" });
  }
}

// Five-role RBAC (Batch 1/5): /admin only ever renders the operational
// Dashboard for operational Personnel — Focal Personnel and the System
// Administrator are redirected server-side before any HTML is sent (see
// app/admin/page.tsx), so both the expected post-login URL and the "page
// has loaded" landmark text differ by account. Landing/heading pairs below
// are what each account's redirect target actually renders; getting either
// wrong here silently made every Focal/System Administrator spec pass or
// fail for the wrong reason instead of asserting their own page state.
// Picked from accountType/isFocal (Phase 2, step 2e), never a role.
const ADMIN_LANDING: Record<"personnel" | "focal" | "systemAdmin", { url: RegExp; ready: (page: Page) => Locator }> = {
  personnel: { url: /\/admin$/, ready: (page) => page.getByText("Incident Reports Over Time") },
  focal: { url: /\/admin\/focal$/, ready: (page) => page.getByText("Focal Dashboard") },
  // getByText("Admin Management") is ambiguous here — the sidebar nav link
  // and the header breadcrumb both render that exact string too — so this
  // one needs the semantic heading role the page's actual <h1> carries.
  systemAdmin: { url: /\/admin\/admins$/, ready: (page) => page.getByRole("heading", { name: "Admin Management" }) },
};

// An account with no accountType (e.g. a throwaway admin a spec just
// created) is plain Personnel.
function landingFor(account: { accountType?: string; isFocal?: boolean }) {
  if (account.accountType === "SYSTEM_ADMIN") return ADMIN_LANDING.systemAdmin;
  return account.isFocal ? ADMIN_LANDING.focal : ADMIN_LANDING.personnel;
}

export async function loginAdmin(
  page: Page,
  account: { email: string; password: string; accountType?: string; isFocal?: boolean },
): Promise<void> {
  const landing = landingFor(account);
  await page.goto("/admin/login");
  const email = page.getByLabel("Email");
  await settleAdminPage(page, email);
  await email.fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await submitWithRetry(page, "Sign In", landing.url);
  await expect(landing.ready(page)).toBeVisible();
}

export async function loginCitizen(
  page: Page,
  account: { email: string; password: string },
): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await submitWithRetry(page, "Sign In", /\/dashboard/);
}

// Manuscript revision Phase 5, step 5b: a ticket needs an Operational
// Assessment with assessed conditions before a Work Order can be created.
// Specs that create Work Orders on a ticket call this first, signed in as
// the ticket's responsible office (the request context carries the session
// cookie). An assessment the ticket already has is kept: only blank
// assessed conditions are filled in, with every other field sent back as
// it was, since a save replaces the whole assessment.
// Ticket Detail is a tabbed workspace: everything outside the selected tab is hidden (and so
// invisible to getByRole), so a test opens the tab that holds what it checks before asserting
// on it. Labels match the tab triggers in components/features/admin/tickets/detail/TicketWorkspace.
export type TicketTabName = "Overview" | "Evidence" | "Decision support" | "Operations" | "Activity";
export async function openTicketTab(page: Page, tab: TicketTabName): Promise<void> {
  const trigger = page.getByRole("tab", { name: new RegExp(`^${tab}`) });
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-selected", "true");
}

export async function ensureAssessment(
  request: APIRequestContext,
  ticketId: number,
  headers: Record<string, string> = {},
): Promise<void> {
  const detail = await request.get(`/api/admin/tickets/${ticketId}`, { headers });
  expect(detail.ok()).toBe(true);
  const existing = ((await detail.json()) as {
    operationalAssessment: (Record<string, unknown> & { assessedConditions: string }) | null;
  }).operationalAssessment;
  if (existing?.assessedConditions.trim()) return;
  const res = await request.post(`/api/admin/tickets/${ticketId}/assessment`, {
    headers: { ...headers, "content-type": "application/json" },
    data: {
      ...(existing
        ? {
            safetyImplications: existing.safetyImplications,
            operationalConstraints: existing.operationalConstraints,
            operationalConstraintNotes: existing.operationalConstraintNotes,
            recommendedAction: existing.recommendedAction,
            actualAction: existing.actualAction ?? undefined,
            interimMitigation: existing.interimMitigation,
            defermentOrReferralReason: existing.defermentOrReferralReason ?? undefined,
            remarks: existing.remarks ?? undefined,
            supportingEvidenceUrl: existing.supportingEvidenceUrl ?? null,
          }
        : {}),
      assessedConditions: "E2E: site checked before creating a work order.",
    },
  });
  expect(res.ok()).toBe(true);
}

// A fresh citizen for a test that submits a real report (per-account limits, docs/testing.md §6).
export async function signupCitizen(page: Page, label: string, prefix = "workorders"): Promise<{ email: string; password: string }> {
  const email = `e2e-${prefix}-${label}-${Date.now()}@porac.ph`;
  const password = "PoracDemo2026!";
  await page.goto("/signup");
  await page.getByLabel("First name").fill("WorkOrder");
  await page.getByLabel("Last name").fill(label);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create Account" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
  return { email, password };
}
