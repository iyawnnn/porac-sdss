import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { generateExifImage } from "../lib/utils/generate-exif-image";
import { E2E_CITIZEN_ACCOUNT, E2E_MEO_ADMIN } from "./test-credentials";
import { loginAdmin as sharedLoginAdmin, loginCitizen as sharedLoginCitizen } from "./helpers";

test.setTimeout(90_000);

const fixtureDir = path.join(process.cwd(), "test-results", "report-form-fixtures");
const noExifFixture = path.join(fixtureDir, "no_exif.jpg");
const outsidePoracFixture = path.join(fixtureDir, "outside_porac.jpg");
const poblacionFixture = path.join(process.cwd(), "public", "uploads", "reports", "01_poblacion.jpg");

async function loginCitizen(page: import("@playwright/test").Page) {
  await sharedLoginCitizen(page, E2E_CITIZEN_ACCOUNT);
  await page.getByRole("link", { name: "My Reports" }).click();
  await expect(page).toHaveURL(/\/reports/);
}

test.beforeAll(async () => {
  mkdirSync(fixtureDir, { recursive: true });
  await sharp({ create: { width: 600, height: 400, channels: 3, background: { r: 130, g: 130, b: 130 } } })
    .jpeg({ quality: 88 })
    .toFile(noExifFixture);
  await generateExifImage({ outputPath: outsidePoracFixture, lat: 14.5, lng: 120.0 });
});

test("baseline security response headers are present on an admin and a citizen page", async ({ page }) => {
  for (const path of ["/admin/login", "/login"]) {
    const response = await page.goto(path);
    const headers = response?.headers() ?? {};
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["permissions-policy"]).toBe("geolocation=(), camera=(), microphone=()");
  }
});

test("MEO admin can open the Porac map without runtime failures", async ({ page }) => {
  const failures: string[] = [];
  page.on("pageerror", error => failures.push(`pageerror: ${error.message}`));
  page.on("response", response => { if (response.status() >= 500) failures.push(`${response.status()} ${response.url()}`); });
  await sharedLoginAdmin(page, E2E_MEO_ADMIN);
  await page.getByRole("link", { name: "Interactive Map" }).click();
  await expect(page).toHaveURL(/\/admin\/map/);
  await expect(page.locator(".leaflet-container")).toBeVisible();
  const image = await page.request.get("/uploads/reports/01_poblacion.jpg");
  expect(image.status()).toBe(200);
  await expect(page.locator("text=Loading tickets...")).toHaveCount(0);
  for (const status of ["active", "all", "Resolved", "Reported"]) {
    const response = await page.goto(`/admin/tickets?status=${status}`);
    expect(response?.status()).toBe(200);
  }
  await page.goto("/admin/flagged", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: /Flagged Reports/ })).toBeVisible();
  await expect.poll(() => failures, { timeout: 10_000 }).toEqual([]);
});

test("citizen header navigates public map, my reports, report form, and logs out", async ({ page }) => {
  const failures: string[] = [];
  page.on("pageerror", error => failures.push(`pageerror: ${error.message}`));
  page.on("response", response => { if (response.status() >= 500) failures.push(`${response.status()} ${response.url()}`); });

  await sharedLoginCitizen(page, E2E_CITIZEN_ACCOUNT);
  await expect(page.locator("header").getByRole("img", { name: "PORAC-SDSS" })).toBeVisible();
  await expect(page.locator("header").getByRole("link", { name: "Dashboard", exact: true })).toHaveAttribute("aria-current", "page");

  await page.locator("header").getByRole("link", { name: "Map", exact: true }).click();
  await expect(page).toHaveURL(/\/map/);
  await expect(page.locator(".leaflet-container")).toBeVisible();
  await expect(page.getByText("Public Report Map")).toBeVisible();

  await page.getByRole("link", { name: "My Reports" }).click();
  await expect(page).toHaveURL(/\/reports/);
  await expect(page.getByRole("heading", { name: "My Reports" })).toBeVisible({ timeout: 25_000 });
  const image = page.locator('img[src^="/uploads/reports/"]').first();
  await expect(image).toBeVisible();
  await expect(image).toHaveJSProperty("complete", true);
  await expect(image).toHaveJSProperty("naturalWidth", 600);

  await expect(page.locator("header").getByRole("link", { name: "My Reports" })).toHaveAttribute("aria-current", "page");
  await page.locator("header").getByRole("link", { name: "Report Hazard" }).click();
  await expect(page).toHaveURL(/\/report/);
  // 15s (vs. the 5s default): this navigation occasionally lands on a
  // transient network stall under sustained --workers=1 full-suite load —
  // same class of environmental flakiness documented in e2e/helpers.ts.
  await expect(page.getByRole("heading", { name: "Report a Hazard" })).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign Out" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/reports");
  await expect(page).toHaveURL(/\/login/);
  await expect.poll(() => failures, { timeout: 10_000 }).toEqual([]);
});

test("citizen dashboard mobile navigation preserves counts, account access, and theme", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await sharedLoginCitizen(page, E2E_CITIZEN_ACCOUNT);

  const response = await page.request.get("/api/reports/mine");
  expect(response.ok()).toBeTruthy();
  const reports = await response.json() as { id: number; title: string; status: string }[];
  const summary = page.getByLabel("Report summary");
  const counts = [
    reports.length,
    reports.filter(({ status }) => status !== "Resolved" && status !== "Rejected").length,
    reports.filter(({ status }) => status === "Resolved").length,
  ];
  await expect(summary.locator('dd[data-slot="kpi-value"]')).toHaveText(counts.map((count) => count.toLocaleString("en-PH")));
  await expect(page.locator(".leaflet-control-zoom-in")).toBeVisible();
  expect(await page.locator("html").evaluate((element) => element.scrollWidth)).toBe(390);

  const menu = page.getByRole("button", { name: "Open navigation" });
  if (reports[0]) {
    const latest = page.getByRole("region", { name: "Recent Reports" });
    await latest.getByRole("link").filter({ hasText: reports[0].title }).first().click();
    await expect(page).toHaveURL(new RegExp(`/dashboard/reports/${reports[0].id}$`));
    await page.getByRole("link", { name: "PORAC-SDSS Home" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  }
  await menu.focus();
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: "Navigation" });
  await expect(sheet.getByRole("link", { name: "Dashboard", exact: true })).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await menu.click();
  await sheet.getByRole("link", { name: "Map", exact: true }).click();
  await expect(page).toHaveURL(/\/map$/);
  await expect(sheet).toBeHidden();

  // Below lg, theme and account controls live in the full-screen menu.
  await menu.click();
  await sheet.getByRole("button", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await sheet.getByRole("link", { name: "Account Settings" }).click();
  await expect(page.getByRole("heading", { name: "Account & Security" })).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
});

test("citizen report form validates EXIF GPS, dynamic barangay search, and Porac bounds", async ({ page }) => {
  const failures: string[] = [];
  page.on("pageerror", error => failures.push(`pageerror: ${error.message}`));
  page.on("response", response => { if (response.status() >= 500) failures.push(`${response.status()} ${response.url()}`); });

  await loginCitizen(page);
  await page.goto("/report");
  await expect(page.getByRole("heading", { name: "Report a Hazard" })).toBeVisible();
  await expect(page.locator(".leaflet-container")).toBeVisible();
  await expect(page.getByText("Please upload a photo first to enable map location pinning.")).toBeVisible();
  await expect(page.getByLabel("Barangay Search")).toBeDisabled();
  await expect(page.getByText("No pin selected")).toBeVisible();

  await page.locator("#photo").setInputFiles(poblacionFixture);
  await expect(page.getByTestId("report-photo-tile-1").getByText("Location found")).toBeVisible();
  await expect(page.getByLabel("Barangay Search")).toBeEnabled();
  await expect.poll(async () => page.getByLabel("Barangay Search").locator("option").count()).toBeGreaterThanOrEqual(29);
  await expect(page.getByLabel("Barangay Search").locator("option").filter({ hasText: "Landmark" })).toHaveCount(0);
  await expect(page.getByText(/Detected Barangay:/)).toBeVisible();
  await expect(page.getByText(/15\./)).toBeVisible();

  await page.getByLabel("Barangay Search").selectOption({ label: "Villa Maria" });
  await page.waitForTimeout(1_000);
  await page.locator(".leaflet-container").click({ position: { x: 300, y: 200 } });
  await expect(page.getByText("The photo's location is more than 50 m from the pin, so this report will be flagged for review.")).toBeVisible();

  // A new pick adds a photo; remove the geotagged one so the summary reflects the next photo alone.
  await page.getByRole("button", { name: "Remove photo 1" }).click();
  await page.locator("#photo").setInputFiles(noExifFixture);
  await expect(page.getByTestId("report-photo-tile-1").getByText("No location data")).toBeVisible();
  await page.getByLabel("Barangay Search").selectOption({ label: "Poblacion" });
  await page.waitForTimeout(1_000);
  await page.locator(".leaflet-container").click({ position: { x: 300, y: 200 } });
  await expect(page.getByText(/Detected Barangay:/)).toBeVisible();

  await page.getByRole("button", { name: "Remove photo 1" }).click();
  await page.locator("#photo").setInputFiles(outsidePoracFixture);
  await expect(page.getByTestId("report-photo-tile-1").getByText("Location outside Porac")).toBeVisible();

  await expect.poll(() => failures, { timeout: 10_000 }).toEqual([]);
});

// Manuscript revision Phase 3, step 3a. The submit at the end is stubbed
// with page.route (as admin-flagged.spec.ts does for its error card): the
// form-only rule under test is that a confirmed Critical gets sent, and a
// real report would add a submission against the 20/hour IP limit
// (docs/testing.md §6) plus a Critical ticket at the top of MEO's queue on
// every run.
// UI Phase 2B.2 moved the full notice to the report form.
test("the emergency notice appears only on the report form at desktop and phone width", async ({ page }) => {
  const title = "For non-emergency concerns only";
  const body =
    "PORAC-SDSS does not replace emergency hotlines, QRT communication channels or established emergency-dispatch procedures. If you or someone else is in immediate danger, contact the appropriate emergency service right away.";

  const notice = page.getByRole("note").filter({ hasText: title });

  async function expectNotice() {
    await expect(notice).toHaveCount(1);
    await expect(notice).toBeVisible();
    await expect(notice).toHaveAccessibleName(title);
    await expect(notice).toContainText(body);
    await expect(notice.getByRole("button")).toHaveCount(0);
  }

  await sharedLoginCitizen(page, E2E_CITIZEN_ACCOUNT);
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(notice).toHaveCount(0);
  await page.goto("/report");
  await expect(page.getByRole("heading", { name: "Report a Hazard" })).toBeVisible();
  await expectNotice();

  await page.setViewportSize({ width: 390, height: 844 });
  await expectNotice();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.goto("/dashboard");
  await expect(notice).toHaveCount(0);
});

test("citizen report form explains each severity and confirms Critical before it can be submitted", async ({ page }) => {
  const failures: string[] = [];
  page.on("pageerror", error => failures.push(`pageerror: ${error.message}`));
  page.on("response", response => { if (response.status() >= 500) failures.push(`${response.status()} ${response.url()}`); });

  await loginCitizen(page);
  // Phone width (after login, which uses the desktop header links).
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/report");
  await expect(page.getByRole("heading", { name: "Report a Hazard" })).toBeVisible();

  const descriptions = {
    Low: "Minor impact. Normal access or use is mostly unaffected.",
    Medium: "Noticeable impact. Access or use is still possible with caution.",
    High: "Major disruption or a clear safety concern.",
    Critical: "Immediate serious danger, or the area or service is effectively blocked or unusable.",
  };
  for (const [level, description] of Object.entries(descriptions)) {
    const option = page.getByRole("radio", { name: level, exact: true });
    await expect(option).toHaveAccessibleDescription(description);
    await expect(page.getByText(description, { exact: true })).toBeVisible();
  }
  // Stacked list, phone width: no horizontal scroll.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  const high = page.getByRole("radio", { name: "High", exact: true });
  const critical = page.getByRole("radio", { name: "Critical", exact: true });
  const dialog = page.getByRole("dialog", { name: "Confirm Critical severity" });

  // "Choose another level" puts back the previous level.
  await high.click();
  await expect(high).toBeChecked();
  await critical.click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Critical means immediate serious danger, or the area or service is effectively blocked or unusable. Is that what you're seeing?");
  await expect(dialog).toContainText("If you or someone else is in immediate danger, contact the appropriate emergency service right away. Submitting a report does not dispatch help.");
  await expect(dialog).not.toContainText("call emergency hotlines");
  await dialog.getByRole("button", { name: "Choose another level" }).click();
  await expect(dialog).toBeHidden();
  await expect(high).toBeChecked();
  await expect(critical).not.toBeChecked();

  // Escape counts as "Choose another level".
  await critical.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(high).toBeChecked();

  // A confirmed Critical changed away and back is asked again.
  await critical.click();
  await dialog.getByRole("button", { name: "Yes, it's Critical" }).click();
  await expect(dialog).toBeHidden();
  await expect(critical).toBeChecked();
  await high.click();
  await critical.click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Yes, it's Critical" }).click();
  await expect(dialog).toBeHidden();
  await expect(critical).toBeChecked();

  // Confirmed, the form submits Critical.
  await page.locator("#photo").setInputFiles(poblacionFixture);
  await expect(page.getByTestId("report-photo-tile-1").getByText("Location found")).toBeVisible();
  await page.getByLabel("Title", { exact: true }).fill("E2E Critical confirmation (stubbed submit)");
  let submittedSeverity: string | null = null;
  await page.route("**/api/reports", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const body = route.request().postDataBuffer()?.toString("latin1") ?? "";
    submittedSeverity = /name="citizen_severity"\r\n\r\n([^\r]*)/.exec(body)?.[1] ?? null;
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ reportId: 0, trackingReference: "E2E-STUB", ticketId: 0, barangay: "Poblacion", assignedOffice: "MEO", needsReview: false }),
    });
  });
  await page.getByRole("button", { name: "Submit Report" }).click();
  await expect(page.getByText(/Report submitted\. Tracking reference: E2E-STUB\./)).toBeVisible();
  // Manuscript revision Phase 6, step 6b: the office's full name, and no
  // internal ticket number or raw office code.
  const submitted = page.getByText(/Report submitted\./);
  await expect(submitted).toContainText("Barangay: Poblacion.");
  await expect(submitted).toContainText("Handled by the Municipal Engineering Office.");
  await expect(submitted).not.toContainText("Ticket #");
  await expect(submitted).not.toContainText("office: MEO");
  expect(submittedSeverity).toBe("Critical");
  await expect(critical).not.toBeChecked();

  await expect.poll(() => failures, { timeout: 10_000 }).toEqual([]);
});
