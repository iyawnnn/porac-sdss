import { expect, test, type Locator, type Page } from "@playwright/test";
import { E2E_CITIZEN_ACCOUNT, E2E_MEO_ADMIN } from "./test-credentials";
import { loginAdmin, loginCitizen, settleAdminPage, signupCitizen } from "./helpers";
import { FAR_LAT, FAR_LNG, PORAC_LAT, PORAC_LNG, evidenceJpeg, plainJpeg } from "./fixtures/photos";

// Multiple photo evidence (docs/multiple-photo-evidence-spec.md). Two real submissions for the whole
// file (the 20/hour report rate limit): one three-photo report, checked on the citizen detail, My
// Reports, staff Ticket Detail and Flagged Reports; then one single-photo report that reuses its
// main photo, to check that staff see DUPLICATE_IMAGE while the citizen only hears "review". The
// first test submits nothing.

test.setTimeout(120_000);

const jpeg = (name: string, buffer: Buffer) => ({ name, mimeType: "image/jpeg", buffer });

interface StaffAttachment {
  position: number;
  image_url: string;
  location_mismatch_m: number | null;
  flags: string[];
}
interface StaffTicketDetail {
  reports: { id: number; max_location_mismatch_m: number | null; flags: string[]; attachments: StaffAttachment[] }[];
}

function photoTiles(page: Page) {
  return page.getByRole("list", { name: "Attached photos" }).getByRole("listitem");
}

async function expectLoaded(image: Locator, src: string) {
  await expect(image).toHaveAttribute("src", src);
  await expect.poll(() => image.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
}

async function staffReport(page: Page, ticketId: number, reportId: number) {
  const response = await page.request.get(`/api/admin/tickets/${ticketId}`);
  expect(response.ok()).toBe(true);
  const body = (await response.json()) as StaffTicketDetail;
  return body.reports.find((report) => report.id === reportId)!;
}

test("the photo step keeps at most three photos and refuses the same photo twice", async ({ page }) => {
  await loginCitizen(page, E2E_CITIZEN_ACCOUNT);
  await page.goto("/report");
  await expect(page.getByText("Up to 3 photos. The first is the main photo.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit Report" })).toBeDisabled();
  // No photos yet: the dashed dropzone is the add input's label.
  await expect(page.locator('label[for="photo"]')).toContainText("Add photos");
  await expect(page.locator('label[for="photo"]')).toContainText("or drop them here");

  const first = await evidenceJpeg({ lat: PORAC_LAT, lng: PORAC_LNG });
  await page.locator("#photo").setInputFiles([
    jpeg("one.jpg", first),
    jpeg("two.jpg", await plainJpeg()),
    jpeg("three.jpg", await plainJpeg()),
    jpeg("four.jpg", await plainJpeg()),
  ]);
  await expect(page.getByRole("alert").filter({ hasText: "Only 3 photos can be attached." })).toBeVisible();
  await expect(photoTiles(page)).toHaveCount(3);
  await expect(page.getByText("3 of 3 photos attached")).toBeVisible();
  // Full: no add row.
  await expect(page.locator('label[for="photo"]')).toHaveCount(0);
  await expect(page.getByText("four.jpg")).toHaveCount(0);
  await expect(page.getByText("Photos: 3 attached")).toBeVisible();
  await expect(page.getByLabel("Add photos")).toBeDisabled();

  // Removing a photo moves focus to the photo that takes its place.
  await page.getByRole("button", { name: "Remove photo 3" }).click();
  await expect(photoTiles(page)).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Remove photo 2" })).toBeFocused();
  await expect(page.getByText("2 of 3 photos attached")).toBeVisible();
  await expect(page.locator('label[for="photo"]')).toContainText("Add photos");
  await expect(page.locator('label[for="photo"]')).toContainText("1 more");

  // The same bytes under another name are still the same photo.
  await page.locator("#photo").setInputFiles(jpeg("one-again.jpg", first));
  await expect(page.getByRole("alert").filter({ hasText: "This photo is already attached." })).toBeVisible();
  await expect(photoTiles(page)).toHaveCount(2);

  // A file dropped on the photo area is added through the same checks as a picked one.
  const dropped = [...(await plainJpeg())];
  const dataTransfer = await page.evaluateHandle((bytes) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(bytes)], "dropped.jpg", { type: "image/jpeg" }));
    return transfer;
  }, dropped);
  await page.getByRole("list", { name: "Attached photos" }).dispatchEvent("drop", { dataTransfer });
  await expect(photoTiles(page)).toHaveCount(3);
  await expect(photoTiles(page).nth(2)).toContainText("dropped.jpg");
});

test.describe.serial("a three-photo report", () => {
  const title = `E2E multi-photo ${Date.now()}`;
  const duplicateTitle = `${title} repeat`;
  let inPorac: Buffer;
  // One fresh citizen submits both reports (per-account report limits, docs/testing.md §6).
  let citizen = { email: "", password: "" };
  let reportId = 0;
  let ticketId = 0;

  test.beforeAll(async () => {
    inPorac = await evidenceJpeg({ lat: PORAC_LAT, lng: PORAC_LNG });
  });

  test("the citizen adds, reorders, removes and replaces photos, then submits once", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    citizen = await signupCitizen(page, "multiphoto", "multiphoto");
    await page.goto("/report");

    const far = await evidenceJpeg({ lat: FAR_LAT, lng: FAR_LNG });
    const noExif = await plainJpeg();

    // A photo without GPS first, then two at once: the pin comes from the first in-Porac photo.
    await page.locator("#photo").setInputFiles(jpeg("no-exif.jpg", noExif));
    await expect(photoTiles(page).nth(0)).toContainText("No location data");
    await page.locator("#photo").setInputFiles([jpeg("in-porac.jpg", inPorac), jpeg("far.jpg", far)]);
    await expect(photoTiles(page)).toHaveCount(3);
    await expect(page.getByText("Set from photo 2's location. Drag the pin to fine-tune.")).toBeVisible();
    await expect(photoTiles(page).nth(2)).toContainText("Location outside Porac");
    await expect(page.getByText("Photo 3's location is more than 50 m from the pin, so this report will be flagged for review.")).toBeVisible();
    // Three tiles with their actions fit the phone width.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    // Make main, from the keyboard: the in-Porac photo moves to position 1, its options button keeps
    // focus, and the pin label follows it. Photo 1 has no Make main item.
    await page.getByRole("button", { name: "Photo 1 options" }).press("Enter");
    await expect(page.getByRole("menuitem", { name: "Replace photo" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Make main photo" })).toHaveCount(0);
    // The menu repeats the photo's full file name, which the row truncates.
    await expect(page.getByRole("menu").getByText("no-exif.jpg", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Photo 2 options" }).press("Enter");
    await page.getByRole("menuitem", { name: "Make main photo" }).press("Enter");
    await expect(photoTiles(page).nth(0)).toContainText("Main");
    await expect(photoTiles(page).nth(0)).toContainText("in-porac.jpg");
    await expect(page.getByRole("button", { name: "Photo 1 options" })).toBeFocused();
    await expect(page.getByText("Set from photo GPS. Drag the pin to fine-tune.")).toBeVisible();

    // Remove the far photo: its warning goes with it.
    await page.getByRole("button", { name: "Remove photo 3" }).click();
    await expect(photoTiles(page)).toHaveCount(2);
    await expect(page.getByText(/more than 50 m from the pin/)).toHaveCount(0);

    // Replace photo 2 (no EXIF) with the far photo, then add the no-EXIF photo back as photo 3.
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Photo 2 options" }).click();
    await page.getByRole("menuitem", { name: "Replace photo" }).click();
    await (await chooser).setFiles(jpeg("far.jpg", far));
    await expect(photoTiles(page).nth(1)).toContainText("far.jpg");
    await page.locator("#photo").setInputFiles(jpeg("no-exif.jpg", noExif));
    await expect(photoTiles(page)).toHaveCount(3);
    await expect(photoTiles(page).nth(2)).toContainText("no-exif.jpg");
    await expect(page.getByText("Photos: 3 attached")).toBeVisible();
    await expect(page.getByText("Photo 2's location is more than 50 m from the pin, so this report will be flagged for review.")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    await page.getByLabel("Title", { exact: true }).fill(title);
    await page.getByLabel("Category", { exact: true }).selectOption({ label: "Pothole / Road Surface Damage" });
    await page.getByRole("radio", { name: "Low" }).check();
    // Chromium omits file-upload bodies from waitForRequest; a route sees them.
    let body = "";
    await page.route("**/api/reports", async (route) => {
      if (route.request().method() === "POST") body = route.request().postDataBuffer()?.toString("latin1") ?? "";
      await route.continue();
    });
    const response = page.waitForResponse((res) => res.url().includes("/api/reports") && res.request().method() === "POST");
    await page.getByRole("button", { name: "Submit Report" }).click();
    await response;
    await page.unroute("**/api/reports");
    expect(body.match(/name="images"/g)).toHaveLength(3);
    expect(body).toMatch(/name="client_submission_id"\r\n\r\n[0-9a-f-]{36}\r\n/);
    const submitted = await response;
    expect(submitted.status()).toBe(201);
    const result = (await submitted.json()) as { reportId: number; ticketId: number; trackingReference: string };
    reportId = result.reportId;
    ticketId = result.ticketId;
    await expect(page.getByText(`Tracking reference: ${result.trackingReference}`, { exact: false })).toBeVisible();
    await expect(photoTiles(page)).toHaveCount(0);
  });

  test("the citizen sees all three photos, in order, and only their URLs", async ({ page }) => {
    await loginCitizen(page, citizen);
    const detail = await page.request.get(`/api/reports/mine/${reportId}`);
    expect(detail.ok()).toBe(true);
    const { report } = (await detail.json()) as { report: { image_url: string; attachments: { position: number; image_url: string }[] } };
    expect(report.attachments.map((photo) => photo.position)).toEqual([1, 2, 3]);
    for (const photo of report.attachments) expect(Object.keys(photo).sort()).toEqual(["image_url", "position"]);
    expect(report.attachments[0].image_url).toBe(report.image_url);
    const urls = report.attachments.map((photo) => photo.image_url);

    // Browsing photos is display-only: no request other than GET may leave the page.
    const writes: string[] = [];
    page.on("request", (request) => {
      if (request.method() !== "GET" && request.url().includes("/api/")) writes.push(`${request.method()} ${request.url()}`);
    });
    await page.goto(`/dashboard/reports/${reportId}`);
    const photos = page.getByRole("group", { name: "Report photos" });
    const first = photos.getByRole("img", { name: `${title}, photo 1 of 3` });
    await expectLoaded(first, urls[0]);
    // The whole photo is shown, uncropped, and there is no thumbnail strip.
    await expect(first).toHaveCSS("object-fit", "contain");
    await expect(photos.getByRole("button", { name: /^Show photo/ })).toHaveCount(0);
    await expect(photos.getByText("1 / 3", { exact: true })).toBeVisible();
    await photos.getByRole("button", { name: "Next photo" }).click();
    await expectLoaded(photos.getByRole("img", { name: `${title}, photo 2 of 3` }), urls[1]);
    await expect(photos.getByText("2 / 3", { exact: true })).toBeVisible();
    await photos.getByRole("button", { name: "Previous photo" }).click();
    await photos.getByRole("button", { name: "Previous photo" }).click();
    // Previous from the first photo wraps to the last.
    await expectLoaded(photos.getByRole("img", { name: `${title}, photo 3 of 3` }), urls[2]);
    // Arrow keys page the carousel while focus is inside it.
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expectLoaded(photos.getByRole("img", { name: `${title}, photo 2 of 3` }), urls[1]);
    await expect(photos.getByText("2 / 3", { exact: true })).toBeVisible();
    await photos.getByRole("button", { name: `${title}, photo 2 of 3` }).click();
    const lightbox = page.getByRole("dialog", { name: "Photo 2 of 3" });
    await expect(lightbox).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expectLoaded(page.getByRole("dialog", { name: "Photo 3 of 3" }).getByRole("img"), urls[2]);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // Focus returns to the large photo that opened the lightbox.
    await expect(page.getByRole("button", { name: `${title}, photo 3 of 3` })).toBeFocused();
    // Viewing another photo never changes the stored main photo or order.
    expect(writes).toEqual([]);
    const after = (await (await page.request.get(`/api/reports/mine/${reportId}`)).json()) as { report: { image_url: string; attachments: { image_url: string }[] } };
    expect(after.report.image_url).toBe(urls[0]);
    expect(after.report.attachments.map((photo) => photo.image_url)).toEqual(urls);
    await page.reload();
    await expectLoaded(page.getByRole("group", { name: "Report photos" }).getByRole("img", { name: `${title}, photo 1 of 3` }), urls[0]);

    await page.goto("/reports");
    const card = page.getByRole("link", { name: `View Details: ${title}, 3 photos` });
    await expect(card).toBeVisible();
    await expect(card.getByText("+2", { exact: true })).toBeVisible();
  });

  test("staff see each photo's own evidence on Ticket Detail and in the flagged drawer", async ({ page }) => {
    await loginAdmin(page, E2E_MEO_ADMIN);
    const report = await staffReport(page, ticketId, reportId);
    const distances = report.attachments.map((photo) => photo.location_mismatch_m).filter((m): m is number => m !== null);
    expect(report.max_location_mismatch_m).toBe(Math.max(...distances));
    expect(report.attachments.map((photo) => photo.flags.includes("LOCATION_MISMATCH"))).toEqual([false, true, false]);
    expect(report.attachments[2].flags).toContain("MISSING_METADATA");
    const largest = `Largest photo distance from pin: ${report.max_location_mismatch_m!.toFixed(0)} m`;
    const farDistance = `${report.attachments[1].location_mismatch_m!.toFixed(0)} m from the pin`;

    await page.goto(`/admin/tickets/${ticketId}?tab=evidence`);
    const card = page.getByTestId(`report-card-${reportId}`);
    await settleAdminPage(page, card);
    await expect(card.getByTestId(`report-photo-${reportId}-1`)).toContainText(`GPS ${String(PORAC_LAT).slice(0, 5)}`);
    await expect(card.getByTestId(`report-photo-${reportId}-2`)).toContainText(`GPS ${String(FAR_LAT).slice(0, 5)}`);
    await expect(card.getByTestId(`report-photo-${reportId}-2`)).toContainText(farDistance);
    await expect(card.getByTestId(`report-photo-${reportId}-3`)).toContainText("No GPS");
    await expect(card.getByTestId(`report-photo-${reportId}-3`)).toContainText("no capture time in the photo");
    await expect(card.getByText(largest, { exact: true })).toBeVisible();
    const gallery = card.getByRole("group", { name: /^Photos for report / });
    await expect(gallery).toHaveAttribute("aria-roledescription", "carousel");
    await expect(gallery.getByText("1 / 3", { exact: true })).toBeVisible();
    await gallery.getByRole("button", { name: "Next photo" }).click();
    await expect(gallery.getByText("2 / 3", { exact: true })).toBeVisible();
    const currentPhoto = gallery.getByRole("img", { name: /^Hazard evidence photo 2 of 3/ });
    await expectLoaded(currentPhoto, report.attachments[1].image_url);
    await expect(currentPhoto).toHaveCSS("object-fit", "contain");
    await expect(gallery.getByRole("button", { name: "Previous photo" })).toBeVisible();
    await expect(gallery.getByRole("button", { name: /^Show photo/ })).toHaveCount(0);
    const viewerTrigger = gallery.getByRole("button", { name: /^Hazard evidence photo 2 of 3/ });
    await viewerTrigger.click();
    const viewer = page.getByRole("dialog", { name: "Photo 2 of 3" });
    await expectLoaded(viewer.getByRole("img"), report.attachments[1].image_url);
    await page.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0);
    await expect(viewerTrigger).toBeFocused();

    await page.goto(`/admin/flagged?search=${encodeURIComponent(title)}`);
    const row = page.locator(`[data-report-row="${reportId}"]`);
    await expect(row).toBeVisible();
    await expect(row).toContainText("3 photos");
    await row.getByRole("button", { name: title, exact: true }).click();
    const drawer = page.getByRole("dialog");
    // Evidence review names the photo each signal came from.
    await expect(drawer.locator('[data-testid="evidence-signal"][data-source="Photo 2"]')).toHaveText(farDistance);
    await expect(drawer.locator('[data-testid="evidence-signal"][data-source="Photo 3"]')).toHaveText("No capture time in the photo");
    // The details under the gallery follow the photo on screen, the clean main photo included.
    const photoDetails = drawer.getByTestId("drawer-photo-details");
    await expect(photoDetails).toContainText("Photo 1 of 3");
    await expect(photoDetails).toContainText(String(PORAC_LAT).slice(0, 5));
    await expect(photoDetails).not.toContainText("Not recorded");
    await expect(drawer.getByText(largest, { exact: true })).toBeVisible();
    const drawerGallery = drawer.getByRole("group", { name: "Evidence photos", exact: true });
    await expect(drawerGallery).toHaveAttribute("aria-roledescription", "carousel");
    await expect(drawerGallery.getByText("1 / 3", { exact: true })).toBeVisible();
    await drawerGallery.getByRole("button", { name: "Next photo" }).click();
    await expect(photoDetails).toContainText("Photo 2 of 3");
    await expect(photoDetails).toContainText(String(FAR_LAT).slice(0, 5));
    await drawerGallery.getByRole("button", { name: "Previous photo" }).click();
    await drawerGallery.getByRole("button", { name: "Previous photo" }).click();
    await expect(drawerGallery.getByText("3 / 3", { exact: true })).toBeVisible();
    await expect(photoDetails).toContainText("Photo 3 of 3");
    await expect(photoDetails).toContainText("Not recorded");
    await expectLoaded(drawerGallery.getByRole("img"), report.attachments[2].image_url);
    await expect(drawerGallery.getByRole("button", { name: "Next photo" })).toBeVisible();
    await expect(drawerGallery.getByRole("button", { name: /^Show photo/ })).toHaveCount(0);
  });

  test("a photo reused in a new report is a duplicate to staff and only a review note to the citizen", async ({ page, browser }) => {
    await loginCitizen(page, citizen);
    await page.goto("/report");
    await page.locator("#photo").setInputFiles(jpeg("in-porac-again.jpg", inPorac));
    await expect(page.getByText("Set from photo GPS. Drag the pin to fine-tune.")).toBeVisible();
    await page.getByLabel("Title", { exact: true }).fill(duplicateTitle);
    await page.getByLabel("Category", { exact: true }).selectOption({ label: "Pothole / Road Surface Damage" });
    await page.getByRole("radio", { name: "Low" }).check();
    const response = page.waitForResponse((res) => res.url().includes("/api/reports") && res.request().method() === "POST");
    await page.getByRole("button", { name: "Submit Report" }).click();
    const submitted = await response;
    expect(submitted.status()).toBe(201);
    const result = (await submitted.json()) as { reportId: number; ticketId: number; needsReview: boolean };
    expect(result.needsReview).toBe(true);
    await expect(page.getByText("This report has been flagged for additional review by city staff.", { exact: false })).toBeVisible();
    const citizenDetail = await page.request.get(`/api/reports/mine/${result.reportId}`);
    expect(citizenDetail.ok()).toBe(true);
    expect(await citizenDetail.text()).not.toContain("DUPLICATE_IMAGE");

    const staffContext = await browser.newContext();
    const staffPage = await staffContext.newPage();
    await loginAdmin(staffPage, E2E_MEO_ADMIN);
    const report = await staffReport(staffPage, result.ticketId, result.reportId);
    expect(report.attachments[0].flags).toContain(`DUPLICATE_IMAGE:${reportId}`);
    expect(report.flags).toContain(`DUPLICATE_IMAGE:${reportId}`);
    await staffPage.goto(`/admin/tickets/${result.ticketId}?tab=evidence`);
    const card = staffPage.getByTestId(`report-card-${result.reportId}`);
    await settleAdminPage(staffPage, card);
    await expect(card.getByTestId(`report-photo-${result.reportId}-1`)).toContainText(`looks like a photo in report #${reportId}`);
    await staffContext.close();
  });
});
