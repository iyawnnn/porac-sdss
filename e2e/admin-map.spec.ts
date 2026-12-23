import { expect, test } from "@playwright/test";
import { E2E_MEO_ADMIN, E2E_MDRRMO_ADMIN, E2E_SYSTEM_ADMIN } from "./test-credentials";
import { loginAdmin as loginAs } from "./helpers";

test.setTimeout(60_000);

async function waitForMapReady(page: import("@playwright/test").Page) {
  await expect(page.locator(".leaflet-container")).toBeVisible();
  await expect(page.getByText("Loading tickets...")).toHaveCount(0);
}

// Manuscript revision Phase 1, step 5 retired the map's Hazard Urgency
// filter. An old link that still carries ?urgency= keeps its other filters
// and simply drops that one — no Urgency control, no urgency in the URL.
test("map loads with query params applied and reflects them in the filter bar", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  await page.goto("/admin/map?category=Pothole%20%2F%20Road%20Surface%20Damage&urgency=High");
  await waitForMapReady(page);

  await page.getByRole("button", { name: /^Filters/ }).click();
  await expect(page.getByLabel("Category", { exact: true })).toHaveText("Pothole / Road Surface Damage");
  await expect(page.getByLabel("Urgency", { exact: true })).toHaveCount(0);

  // Any filter change rebuilds the URL from parsed state, so the retired key drops.
  await page.getByLabel("Status", { exact: true }).click();
  await page.getByRole("option", { name: "Reported", exact: true }).click();
  await expect(page).toHaveURL(/[?&]status=Reported(&|$)/);
  await expect(page).not.toHaveURL(/[?&]urgency=/);
});

test("the map legend has no categorical Operational Priority bands", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  await page.goto("/admin/map");
  await waitForMapReady(page);

  await page.getByRole("button", { name: "Legend", exact: true }).click();
  await expect(page.getByText("Operational Priority (outer ring)", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Numbered circles are ticket clusters. Heatmap intensity shows Operational Priority continuously.", { exact: true })).toBeVisible();
  await expect(page.getByText(/^(Low|Medium|High) \(\d/)).toHaveCount(0);
  await expect(page.getByText(/Hazard Urgency/)).toHaveCount(0);
});

// Q-13: the pin's accessible label carries the number; no ring, size or colour does.
test("map pins name the category and the numeric Operational Priority", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  await page.goto("/admin/map");
  await waitForMapReady(page);
  const pins = page.locator(".public-pin [role=img]");
  while ((await pins.count()) === 0) {
    await page.locator(".public-cluster").first().dispatchEvent("click");
    await expect(page.locator(".leaflet-zoom-anim, .leaflet-cluster-anim")).toHaveCount(0);
  }
  await expect(pins.first()).toHaveAttribute("aria-label", /, operational priority (\d{1,3} of 100|not set)$/);
});

test("mobile layer sheet preserves the heatmap and boundary controls", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginAs(page, E2E_MEO_ADMIN);
  await page.goto("/admin/map");
  await waitForMapReady(page);

  const layers = page.getByRole("button", { name: "Layers", exact: true });
  await layers.click();
  const controls = page.getByRole("dialog", { name: "Map Layers" });
  await expect(controls).toBeVisible();
  await controls.getByRole("radio", { name: "Heatmap" }).click();
  await expect(page).toHaveURL(/[?&]layer=heatmap(&|$)/);
  const boundaries = controls.getByRole("button", { name: "Toggle barangay and municipal boundaries" });
  await expect(boundaries).toHaveAttribute("aria-pressed", "true");
  await boundaries.click();
  await expect(boundaries).toHaveAttribute("aria-pressed", "false");
  await controls.getByRole("button", { name: "Close", exact: true }).click();
  await expect(layers).toBeFocused();
});

test("changing a map filter updates the URL", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  await page.goto("/admin/map");
  await waitForMapReady(page);

  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByLabel("Category", { exact: true }).click();
  await page.getByRole("option", { name: "Illegal Dumping Affecting Drainage or Road" }).click();

  await expect(page).toHaveURL(/[?&]category=Illegal(%20|\+)Dumping/);
});

test("refreshing the map page preserves selected filters", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  await page.goto("/admin/map?category=Fallen%20Tree%20or%20Storm-Related%20Road%20Obstruction&status=Reported");
  await waitForMapReady(page);

  await page.reload();
  await waitForMapReady(page);

  await page.getByRole("button", { name: /^Filters/ }).click();
  await expect(page.getByLabel("Category", { exact: true })).toHaveText("Fallen Tree or Storm-Related Road Obstruction");
  await expect(page.getByLabel("Status", { exact: true })).toHaveText("Reported");
});

test("clearing filters removes the query params from the URL", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  await page.goto("/admin/map?category=Pothole%20%2F%20Road%20Surface%20Damage&urgency=High");
  await waitForMapReady(page);

  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByRole("button", { name: "Reset filters" }).click();

  await expect(page).toHaveURL(/\/admin\/map$/);
});

test("invalid query params fail safely instead of crashing or matching nothing silently", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  const response = await page.goto("/admin/map?category=NotARealCategory&urgency=Extreme&status=Bogus&layer=explode");
  expect(response?.status()).toBe(200);
  await waitForMapReady(page);

  await page.getByRole("button", { name: /^Filters/ }).click();
  await expect(page.getByLabel("Category", { exact: true })).toHaveText("All categories");
  await expect(page.getByLabel("Urgency", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Status", { exact: true })).toHaveText("All statuses");
});

test("MEO office admin cannot use a doctored ?office= param to view another office's markers", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);

  let geoResponseOffice: string | null = null;
  page.on("response", (res) => {
    if (res.url().includes("/api/admin/tickets/geo")) geoResponseOffice = new URL(res.url()).searchParams.get("office");
  });

  await page.goto("/admin/map?office=MDRRMO");
  await waitForMapReady(page);

  // The map's own geo request uses the session office, not the doctored
  // param, and no Office control is offered to switch it (the redesigned
  // map no longer shows a "My Office" label; the session office stays in
  // the sidebar account card). The server-side TicketsController.geo
  // endpoint re-derives office from the session regardless of what's requested.
  expect(geoResponseOffice).toBe("MEO");
  await expect(page.getByRole("group", { name: "Office" })).toHaveCount(0);
  await expect(page.getByLabel("Office", { exact: true })).toHaveCount(0);
});

test("the real security boundary is the API, not the UI: a hand-crafted request with ?office=MDRRMO from an MEO session never returns MDRRMO markers", async ({ page, request }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  const cookies = await page.context().cookies();
  const cookie = cookies.find((c) => c.name === "ac_admin_session");
  const headers: Record<string, string> = cookie ? { cookie: `${cookie.name}=${cookie.value}` } : {};

  const res = await request.get("/api/admin/tickets/geo?office=MDRRMO", { headers });
  expect(res.ok()).toBe(true);
  const tickets = (await res.json()) as { assigned_office: string }[];
  expect(tickets.every((t) => t.assigned_office === "MEO")).toBe(true);
});

// Batch 6 (five-role E2E reconciliation): these two tests used to exercise
// the map's office picker/filter as system_admin — a control that only
// ever rendered for system_admin's city-wide map view. Batch 1 of the
// five-role architecture removed system_admin's operational Map access
// entirely on the backend (OperationalStaffGuard denies GET
// /admin/tickets/geo), but this batch found the frontend page itself had
// NOT been updated to match: app/admin/map/page.tsx makes no server-side
// API call of its own (unlike every sibling operational page), so it kept
// rendering the full interactive map shell — including a still-clickable
// Office picker — with only a small inline "Tickets Unavailable" banner
// where pins would be. No data actually leaked (the API stayed guarded),
// but the page presented an operational surface to a denied role. Fixed
// in app/admin/map/page.tsx (an explicit operational-Personnel-only gate,
// matching the access-denied state Work Orders/Ticket Queue/Reports use) —
// this test pins that fix.
test("system admin cannot reach the Interactive Map at all", async ({ page }) => {
  await loginAs(page, E2E_SYSTEM_ADMIN);
  await page.goto("/admin/map?office=MDRRMO");
  await expect(page.getByText("You don't have access to this page.")).toBeVisible();
  await expect(page.locator(".leaflet-container")).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Office" })).toHaveCount(0);
});

test("MDRRMO office admin's map loads their own office's tickets with no office switcher", async ({ page }) => {
  await loginAs(page, E2E_MDRRMO_ADMIN);

  let geoResponseOffice: string | null = null;
  page.on("response", (res) => {
    if (res.url().includes("/api/admin/tickets/geo")) geoResponseOffice = new URL(res.url()).searchParams.get("office");
  });

  await page.goto("/admin/map");
  await waitForMapReady(page);
  expect(geoResponseOffice).toBe("MDRRMO");
  await expect(page.getByRole("group", { name: "Office" })).toHaveCount(0);
});

// Map Presets link-text/href/navigation coverage was removed here — Map
// Presets no longer renders anywhere in the product (Phase 3 correction:
// cut from the dashboard-landing composition, no other route currently
// renders it). See e2e/admin-dashboard.spec.ts's "legacy dashboard sections
// no longer render on /admin" for the replacement negative-assertion
// coverage. The sidebar-integrity guard below is unrelated to Map Presets'
// own visibility and stays.

test("no fake sidebar item was added for map presets", async ({ page }) => {
  await loginAs(page, E2E_MEO_ADMIN);
  await page.goto("/admin");
  const nav = page.getByRole("navigation", { name: "Admin" });
  await expect(nav.getByRole("link", { name: "Map Presets" })).toHaveCount(0);
  // Reports & Exports, Barangay Insights, and Notifications are separate,
  // real routes added since this count was fixed at 5 — all are counted here too.
  await expect(nav.getByRole("link")).toHaveCount(8);
});
