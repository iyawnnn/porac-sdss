import { expect, test, type Page } from "@playwright/test";
import exifr from "exifr";
import piexif from "piexifjs";
import sharp from "sharp";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  E2E_CITIZEN_ACCOUNT,
  E2E_FOCAL_ADMIN,
  E2E_MDRRMO_ADMIN,
  E2E_MEO_ADMIN,
} from "./test-credentials";
import { loginAdmin, loginCitizen, settleAdminPage, signupCitizen } from "./helpers";

const LAT = 15.0711;
const LNG = 120.5401;
const EVIDENCE_DIR = process.env.CP1_EVIDENCE_DIR;

type UploadResults = { citizenImageUrl?: string; resolutionImageUrl?: string };

function saveResult(patch: UploadResults) {
  if (!EVIDENCE_DIR) return;
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const resultFile = join(EVIDENCE_DIR, "e2e-upload-results.json");
  const current = existsSync(resultFile)
    ? (JSON.parse(readFileSync(resultFile, "utf8")) as UploadResults)
    : {};
  writeFileSync(resultFile, JSON.stringify({ ...current, ...patch }, null, 2));
}

function stamp(date: Date): string {
  const local = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${local.getUTCFullYear()}:${pad(local.getUTCMonth() + 1)}:${pad(local.getUTCDate())} ${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}`;
}

function dms(value: number): [[number, number], [number, number], [number, number]] {
  const absolute = Math.abs(value);
  const degrees = Math.floor(absolute);
  const minutesFloat = (absolute - degrees) * 60;
  const minutes = Math.floor(minutesFloat);
  const seconds = Math.round((minutesFloat - minutes) * 60 * 10_000);
  return [[degrees, 1], [minutes, 1], [seconds, 10_000]];
}

async function syntheticJpeg({
  lat = LAT,
  lng = LNG,
  date = new Date(),
  gps = true,
}: { lat?: number; lng?: number; date?: Date; gps?: boolean } = {}): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#d9e7ef"/><rect width="150" height="120" fill="#ef2010"/><circle cx="480" cy="320" r="42" fill="#1848dc"/></svg>`;
  const jpeg = await sharp(Buffer.from(svg)).jpeg({ quality: 94 }).toBuffer();
  const exif = {
    "0th": {
      [piexif.ImageIFD.Make]: "PORAC-CP1-IT",
      [piexif.ImageIFD.Model]: "Synthetic Orientation Test",
      [piexif.ImageIFD.Orientation]: 6,
    },
    Exif: { [piexif.ExifIFD.DateTimeOriginal]: stamp(date) },
    GPS: gps
      ? {
          [piexif.GPSIFD.GPSLatitudeRef]: lat >= 0 ? "N" : "S",
          [piexif.GPSIFD.GPSLatitude]: dms(lat),
          [piexif.GPSIFD.GPSLongitudeRef]: lng >= 0 ? "E" : "W",
          [piexif.GPSIFD.GPSLongitude]: dms(lng),
        }
      : {},
    "1st": {},
    thumbnail: null,
  };
  const dataUrl = `data:image/jpeg;base64,${jpeg.toString("base64")}`;
  return Buffer.from(piexif.insert(piexif.dump(exif), dataUrl).split(",")[1], "base64");
}

function jpegMagicCorrupt(): Buffer {
  return Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
}

async function chooseManualPin(page: Page) {
  await page.locator(".leaflet-container").click();
  await expect(page.getByText("Set manually.", { exact: true })).toBeVisible();
}

async function fillReport(page: Page, title: string, category = "Pothole / Road Surface Damage") {
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Category", { exact: true }).selectOption({ label: category });
  await page.getByLabel("Description", { exact: false }).fill("Synthetic upload-hardening browser evidence.");
  await page.getByRole("radio", { name: "Low" }).check();
}

async function reportCount(page: Page): Promise<number> {
  const response = await page.request.get("/api/reports/mine/page?pageSize=1&page=1");
  expect(response.ok()).toBe(true);
  return ((await response.json()) as { total: number }).total;
}

async function assertStoredImage(url: string, checkOrientation = true) {
  const response = await fetch(url);
  expect(response.status).toBe(200);
  const bytes = Buffer.from(await response.arrayBuffer());
  const metadata = await exifr.parse(bytes, { gps: true });
  expect(metadata?.GPSLatitude).toBeUndefined();
  expect(metadata?.GPSLongitude).toBeUndefined();
  expect(metadata?.Make).toBeUndefined();
  expect(metadata?.Model).toBeUndefined();
  expect(metadata?.DateTimeOriginal).toBeUndefined();
  const image = sharp(bytes);
  const info = await image.metadata();
  expect(info.orientation).toBeUndefined();
  if (checkOrientation) {
    expect(info.width).toBe(400);
    expect(info.height).toBe(600);
    const { data, info: raw } = await image.removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const x = raw.width - 35;
    const y = 35;
    const offset = (y * raw.width + x) * raw.channels;
    expect(data[offset]).toBeGreaterThan(180);
    expect(data[offset + 1]).toBeLessThan(100);
    expect(data[offset + 2]).toBeLessThan(100);
  }
  const thumbUrl = url.replace("/upload/", "/upload/c_fill,w_128,h_128,f_auto,q_auto/");
  expect((await fetch(thumbUrl)).status).toBe(200);
}

async function advanceToInProgress(page: Page, ticketId: number) {
  for (const expectedStatus of ["Reported", "Under Review"]) {
    const response = await page.request.post(`/api/admin/tickets/${ticketId}/status`, {
      multipart: { expectedStatus },
    });
    expect(response.ok()).toBe(true);
  }
}

test.setTimeout(120_000);

test("citizen upload format, corrupt-image, and manual-location messages work at desktop and mobile", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginCitizen(page, E2E_CITIZEN_ACCOUNT);
  await page.goto("/report");

  const photo = page.locator("#photo");
  await photo.setInputFiles({ name: "unsupported.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") });
  await expect(page.getByRole("alert").filter({ hasText: "This file type isn't supported. Choose a JPEG, PNG or WebP photo." })).toHaveText("This file type isn't supported. Choose a JPEG, PNG or WebP photo.");
  await photo.setInputFiles({ name: "unsupported.heic", mimeType: "application/octet-stream", buffer: Buffer.from("heic") });
  await expect(page.getByRole("alert").filter({ hasText: "This photo format (HEIC) isn't supported. Choose Most Compatible in camera settings, or share the photo as JPG." })).toHaveText("This photo format (HEIC) isn't supported. Choose Most Compatible in camera settings, or share the photo as JPG.");

  await photo.setInputFiles({ name: "manual-pin.jpg", mimeType: "image/jpeg", buffer: await syntheticJpeg({ gps: false }) });
  await expect(page.getByText("No GPS Metadata Found in Photo. Please click the map to select the hazard location manually.")).toBeVisible();
  await chooseManualPin(page);

  const corrupt = jpegMagicCorrupt();
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    // A pick adds a photo, so the corrupt file is always sent alone as photo 1.
    await page.getByRole("button", { name: "Remove photo 1" }).click();
    await photo.setInputFiles({ name: "corrupt.jpg", mimeType: "image/jpeg", buffer: corrupt });
    await expect(page.getByText("No GPS Metadata Found in Photo. Please click the map to select the hazard location manually.")).toBeVisible();
    await chooseManualPin(page);
    await fillReport(page, `E2E CP1 corrupt photo ${Date.now()}`);
    const rejected = page.waitForResponse((response) => response.url().includes("/api/reports") && response.request().method() === "POST");
    await page.getByRole("button", { name: /^(Submit Report|Try again)$/ }).click();
    expect((await rejected).status()).toBe(400);
    await expect(page.getByRole("alert").filter({ hasText: "Photo 1 isn't a supported image (JPG, PNG or WebP)." })).toBeVisible();
  }
});

test("orientation-aware EXIF report stores a stripped image, thumbnail, and detail photo", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signupCitizen(page, "orientation", "upload");
  await page.goto("/report");
  const jpeg = await syntheticJpeg();
  const sourceExif = await exifr.parse(jpeg, { gps: true });
  expect(sourceExif?.latitude).toBeCloseTo(LAT, 4);
  expect(sourceExif?.Make).toBe("PORAC-CP1-IT");
  expect(sourceExif?.Model).toBe("Synthetic Orientation Test");
  expect(sourceExif?.DateTimeOriginal).toBeTruthy();

  await page.locator("#photo").setInputFiles({ name: "orientation-6-evidence.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await expect(page.getByText("GPS Metadata Verified (EXIF Found)")).toBeVisible();
  await expect(page.getByText("Set from photo GPS. Drag the pin to fine-tune.")).toBeVisible();
  await fillReport(page, `E2E CP1 citizen EXIF ${Date.now()}`);
  const responsePromise = page.waitForResponse((response) => response.url().includes("/api/reports") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Submit Report" }).click();
  const response = await responsePromise;
  expect(response.ok()).toBe(true);
  const submitted = (await response.json()) as { reportId: number; trackingReference: string };
  await expect(page.getByText(`Tracking reference: ${submitted.trackingReference}`, { exact: false })).toBeVisible();

  await page.goto("/reports");
  await expect(page.getByRole("heading", { name: "My Reports" })).toBeVisible();
  const card = page.getByRole("link", { name: new RegExp(`View Details: E2E CP1 citizen EXIF`) }).first();
  await expect(card).toBeVisible();
  const thumb = card.locator("img");
  await expect.poll(async () => thumb.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  if (EVIDENCE_DIR) await page.screenshot({ path: join(EVIDENCE_DIR, "citizen-report-desktop.png"), fullPage: true });

  const detailResponse = await page.goto(`/dashboard/reports/${submitted.reportId}`);
  expect(detailResponse?.status()).toBe(200);
  const detailImage = page.getByRole("img", { name: new RegExp(`E2E CP1 citizen EXIF`) });
  await expect.poll(async () => detailImage.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  const detail = await page.request.get(`/api/reports/mine/${submitted.reportId}`);
  expect(detail.status()).toBe(200);
  const detailBody = (await detail.json()) as { report: { image_url: string } };
  await assertStoredImage(detailBody.report.image_url);
  saveResult({ citizenImageUrl: detailBody.report.image_url });
});

test("upload byte, Content-Length, and 25 MP limits reject without creating reports", async ({ page }) => {
  await loginCitizen(page, E2E_CITIZEN_ACCOUNT);
  const before = await reportCount(page);
  const baseJpeg = await syntheticJpeg();
  const common = {
    title: `E2E CP1 rejected upload ${Date.now()}`,
    category: "Pothole / Road Surface Damage",
    citizen_severity: "Low",
    lat: String(LAT),
    lng: String(LNG),
  };
  const fileLimitBytes = Buffer.concat([baseJpeg, Buffer.alloc(8 * 1024 * 1024 + 1 - baseJpeg.length)]);
  const fileLimit = await page.request.post("/api/reports", {
    multipart: { ...common, image: { name: "over-8mb.jpg", mimeType: "image/jpeg", buffer: fileLimitBytes } },
  });
  expect(fileLimit.status()).toBe(413);
  const tooLarge = "These photos are too large. Each photo must be under 8 MB and all photos under 10 MB together.";
  expect(((await fileLimit.json()) as { message: string }).message).toBe(tooLarge);

  // Report envelope: a Content-Length over 10.5 MiB is refused before multer buffers anything.
  const envelopeBytes = Buffer.concat([baseJpeg, Buffer.alloc(10.5 * 1024 * 1024 + 1024 - baseJpeg.length)]);
  const envelope = await page.request.post("/api/reports", {
    multipart: { ...common, images: { name: "over-envelope.jpg", mimeType: "image/jpeg", buffer: envelopeBytes } },
  });
  expect(envelope.status()).toBe(413);
  expect(((await envelope.json()) as { message: string }).message).toBe(tooLarge);

  // Aggregate: three photos, each under 8 MB, over 10 MiB together but under the
  // envelope. Playwright's multipart option cannot repeat a field, so build it by hand.
  const boundary = "----e2eAggregateLimit";
  const parts: Buffer[] = Object.entries(common).map(([k, v]) =>
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`),
  );
  for (const n of [1, 2, 3]) {
    parts.push(
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="images"; filename="part-${n}.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),
      Buffer.concat([baseJpeg, Buffer.alloc(3.45 * 1024 * 1024 - baseJpeg.length, n)]),
      Buffer.from("\r\n"),
    );
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  const aggregateBody = Buffer.concat(parts);
  expect(aggregateBody.length).toBeGreaterThan(10 * 1024 * 1024);
  expect(aggregateBody.length).toBeLessThan(10.5 * 1024 * 1024);
  const aggregate = await page.request.post("/api/reports", {
    headers: { "Content-Type": `multipart/form-data; boundary=${boundary}` },
    data: aggregateBody,
  });
  expect(aggregate.status()).toBe(413);
  expect(((await aggregate.json()) as { message: string }).message).toBe(tooLarge);

  const hugePng = await sharp({ create: { width: 6000, height: 5000, channels: 3, background: "#6b8" } }).png().toBuffer();
  const highResolution = await page.request.post("/api/reports", {
    multipart: { ...common, images: { name: "over-25mp.png", mimeType: "image/png", buffer: hugePng } },
  });
  expect(highResolution.status()).toBe(400);
  expect(((await highResolution.json()) as { message: string }).message).toBe("Photo 1 is too large. Please choose a smaller photo.");
  expect(await reportCount(page)).toBe(before);
});

test("mismatched stale evidence stays flagged and corrupt then valid resolution photos preserve privacy", async ({ page, browser }) => {
  await signupCitizen(page, "stale", "upload");
  const oldJpeg = await syntheticJpeg({ date: new Date(Date.now() - 26 * 60 * 60 * 1000) });
  const submitted = await page.request.post("/api/reports", {
    multipart: {
      title: `E2E CP1 mismatch stale ${Date.now()}`,
      category: "Localized Flooding",
      citizen_severity: "Low",
      lat: String(LAT + 0.0015),
      lng: String(LNG),
      image: { name: "stale-location-evidence.jpg", mimeType: "image/jpeg", buffer: oldJpeg },
    },
  });
  expect(submitted.ok()).toBe(true);
  const created = (await submitted.json()) as { reportId: number; ticketId: number };

  const focalContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const focalPage = await focalContext.newPage();
  await loginAdmin(focalPage, E2E_FOCAL_ADMIN);
  await expect(focalPage.getByText("Focal Dashboard")).toBeVisible();
  await focalPage.goto("/admin/focal/intake");
  await expect(focalPage.getByRole("heading", { name: "Intake Queue" })).toBeVisible();
  const focalDetailResponse = await focalPage.goto(`/admin/focal/intake/${created.reportId}`);
  expect(focalDetailResponse?.status()).toBe(200);
  await expect(focalPage.getByText("Decision Support", { exact: true })).toBeVisible();

  const staffContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const staffPage = await staffContext.newPage();
  await loginAdmin(staffPage, E2E_MDRRMO_ADMIN);
  await staffPage.goto(`/admin/tickets/${created.ticketId}`);
  await settleAdminPage(staffPage, staffPage.getByRole("heading", { level: 1 }));
  const detailResponse = await staffPage.request.get(`/api/admin/tickets/${created.ticketId}`);
  expect(detailResponse.ok()).toBe(true);
  const before = (await detailResponse.json()) as {
    ticket: { status: string; resolution_image_url: string | null; resolution_notes: string | null; resolved_at: string | null };
    reports: { id: number; image_url: string; flags: string[]; location_mismatch_m: number | null; exif_data: Record<string, unknown> | null; exif_captured_at: string | null }[];
    history: unknown[];
  };
  const report = before.reports.find((item) => item.id === created.reportId)!;
  expect(report.flags).toContain("LOCATION_MISMATCH");
  expect(report.flags).toContain("STALE_EVIDENCE");
  expect(report.location_mismatch_m).toBeGreaterThan(100);
  expect(report.exif_data?.Make).toBe("PORAC-CP1-IT");
  expect(report.exif_data?.Model).toBe("Synthetic Orientation Test");
  expect(report.exif_captured_at).toBeTruthy();
  await assertStoredImage(report.image_url);

  await advanceToInProgress(staffPage, created.ticketId);
  await staffPage.reload();
  await settleAdminPage(staffPage, staffPage.getByRole("heading", { level: 1 }));
  const beforeCorruptResponse = await staffPage.request.get(`/api/admin/tickets/${created.ticketId}`);
  expect(beforeCorruptResponse.ok()).toBe(true);
  const beforeCorrupt = (await beforeCorruptResponse.json()) as typeof before;
  const corruptResolution = await staffPage.request.post(`/api/admin/tickets/${created.ticketId}/status`, {
    multipart: {
      outcome: "MUNICIPAL_ACTION_COMPLETED",
      notes: "E2E corrupt resolution image test",
      expectedStatus: "In Progress",
      image: { name: "corrupt-resolution.jpg", mimeType: "image/jpeg", buffer: jpegMagicCorrupt() },
    },
  });
  expect(corruptResolution.status()).toBe(400);
  expect(((await corruptResolution.json()) as { message: string }).message).toContain("Upload a valid JPEG, PNG, or WebP photo.");
  const after = (await (await staffPage.request.get(`/api/admin/tickets/${created.ticketId}`)).json()) as typeof before;
  expect(after.ticket.status).toBe(beforeCorrupt.ticket.status);
  expect(after.ticket.resolution_image_url).toBe(beforeCorrupt.ticket.resolution_image_url);
  expect(after.ticket.resolution_notes).toBe(beforeCorrupt.ticket.resolution_notes);
  expect(after.ticket.resolved_at).toBe(beforeCorrupt.ticket.resolved_at);
  expect(after.history).toHaveLength(beforeCorrupt.history.length);

  const resolutionJpeg = await syntheticJpeg({ lat: LAT, lng: LNG });
  await staffPage.getByRole("button", { name: "Advance to Resolved" }).click();
  const dialog = staffPage.getByRole("dialog", { name: "Mark ticket resolved" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("radio", { name: /Municipal action completed/ }).check();
  await dialog.getByLabel("Resolution notes (shown to the citizen)").fill("E2E synthetic resolution evidence.");
  await dialog.locator("#resolve-photo").setInputFiles({ name: "staff-resolution.jpg", mimeType: "image/jpeg", buffer: resolutionJpeg });
  await dialog.getByRole("button", { name: "Mark resolved" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(staffPage.getByTestId("resolution-card")).toContainText("E2E synthetic resolution evidence.");
  const resolvedDetail = (await (await staffPage.request.get(`/api/admin/tickets/${created.ticketId}`)).json()) as {
    ticket: { resolution_image_url: string | null };
  };
  expect(resolvedDetail.ticket.resolution_image_url).toBeTruthy();
  await assertStoredImage(resolvedDetail.ticket.resolution_image_url!);
  saveResult({ resolutionImageUrl: resolvedDetail.ticket.resolution_image_url! });

  await page.goto(`/dashboard/reports/${created.reportId}`);
  await expect(page.getByRole("heading", { name: "Case Closure Summary" })).toBeVisible();
  const closurePhoto = page.getByRole("img", { name: "Photo taken by staff confirming the resolution" });
  await expect.poll(async () => closurePhoto.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

  const meoContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const meoPage = await meoContext.newPage();
  await loginAdmin(meoPage, E2E_MEO_ADMIN);
  const insights = await meoPage.goto("/admin/barangay-insights");
  expect(insights?.status()).toBe(200);
  await expect(meoPage.getByRole("heading", { name: "Barangay Insights" })).toBeVisible();

  await meoContext.close();
  await focalContext.close();
  await staffContext.close();
});

test("a recoverable 503 and a cut-short 201 keep the form and key, a double click sends once, one report results; mobile resolve 413 copy is clear", async ({ page, browser }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signupCitizen(page, "retry", "upload");
  await page.goto("/report");
  await page.locator("#photo").setInputFiles({ name: "retry-orientation.jpg", mimeType: "image/jpeg", buffer: await syntheticJpeg({ lat: LAT - 0.0005 }) });
  await expect(page.getByText("GPS Metadata Verified (EXIF Found)")).toBeVisible();
  const title = `E2E CP1 retry duplicate ${Date.now()}`;
  await fillReport(page, title);

  // Every POST's idempotency key, in order. The first is refused before it reaches the API; the second
  // reaches it and creates the report, but its 201 body is cut short; the third must replay it.
  const keys: string[] = [];
  let createdReportId = 0;
  await page.route("**/api/reports", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    keys.push(route.request().postDataBuffer()?.toString("latin1").match(/name="client_submission_id"\r\n\r\n([^\r]+)/)?.[1] ?? "");
    if (keys.length === 1) {
      return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ statusCode: 503, message: "We couldn't save your photo. Your report was not submitted. Please try again.", error: "Service Unavailable" }) });
    }
    if (keys.length === 2) {
      const real = await route.fetch();
      expect(real.status()).toBe(201);
      createdReportId = ((await real.json()) as { reportId: number }).reportId;
      return route.fulfill({ status: 201, contentType: "application/json", body: '{"reportId":' });
    }
    return route.continue();
  });
  await page.getByRole("button", { name: "Submit Report" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "We couldn't save your photo. Your report was not submitted. Please try again." })).toHaveText("We couldn't save your photo. Your report was not submitted. Please try again.");
  expect(await page.getByLabel("Title", { exact: true }).inputValue()).toBe(title);
  expect(await page.getByLabel("Category", { exact: true }).inputValue()).toBe("Pothole / Road Surface Damage");
  expect(await page.getByLabel("Description", { exact: false }).inputValue()).toBe("Synthetic upload-hardening browser evidence.");
  await expect(page.getByRole("radio", { name: "Low" })).toBeChecked();
  await expect(page.getByText("Set from photo GPS. Drag the pin to fine-tune.")).toBeVisible();
  await expect(page.getByText("retry-orientation.jpg")).toBeVisible();

  const before = await reportCount(page);
  // The kept idempotency key is reused, so a double click sends one request.
  await page.getByRole("button", { name: "Try again" }).dblclick();
  // The report was created, but the cut-short 201 is no receipt: everything stays for another try.
  await expect(page.getByRole("alert").filter({ hasText: "We couldn't confirm your report was received." })).toBeVisible();
  expect(keys).toHaveLength(2);
  expect(await page.getByLabel("Title", { exact: true }).inputValue()).toBe(title);
  await expect(page.getByText("retry-orientation.jpg")).toBeVisible();

  const replayed = page.waitForResponse((response) => response.url().includes("/api/reports") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Try again" }).click();
  const replay = await replayed;
  expect(replay.status()).toBe(200);
  expect(((await replay.json()) as { reportId: number }).reportId).toBe(createdReportId);
  await expect(page.getByText("Report submitted. Tracking reference:", { exact: false })).toBeVisible();
  expect(keys).toHaveLength(3);
  expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(new Set(keys).size).toBe(1);
  expect(await reportCount(page)).toBe(before + 1);
  await page.unroute("**/api/reports");
  const createdList = await page.request.get("/api/reports/mine");
  expect(createdList.ok()).toBe(true);
  const items = (await createdList.json()) as { ticket_id: number; title: string }[];
  const recovered = items.find((item) => item.title === title);
  expect(recovered).toBeTruthy();

  const staffContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const staffPage = await staffContext.newPage();
  await loginAdmin(staffPage, E2E_MEO_ADMIN);
  const ticketId = recovered!.ticket_id;
  await advanceToInProgress(staffPage, ticketId);
  await staffPage.setViewportSize({ width: 390, height: 844 });
  await staffPage.goto(`/admin/tickets/${ticketId}`);
  await settleAdminPage(staffPage, staffPage.getByRole("heading", { level: 1 }));
  await staffPage.getByRole("button", { name: "Advance to Resolved" }).click();
  const dialog = staffPage.getByRole("dialog", { name: "Mark ticket resolved" });
  await dialog.getByRole("radio", { name: /Municipal action completed/ }).check();
  await dialog.getByLabel("Resolution notes (shown to the citizen)").fill("E2E intercepted resolution upload failure.");
  await dialog.locator("#resolve-photo").setInputFiles({ name: "proof.jpg", mimeType: "image/jpeg", buffer: await syntheticJpeg() });
  await staffPage.route(`**/api/admin/tickets/${ticketId}/status`, (route) => route.fulfill({ status: 413, contentType: "application/json", body: JSON.stringify({ statusCode: 413, message: "File too large", error: "Payload Too Large" }) }));
  await dialog.getByRole("button", { name: "Mark resolved" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("This photo is too large. Choose a photo under 8 MB.");
  expect(await staffPage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  if (EVIDENCE_DIR) await staffPage.screenshot({ path: join(EVIDENCE_DIR, "resolve-upload-error-mobile.png"), fullPage: true });
  const finalTicket = (await (await staffPage.request.get(`/api/admin/tickets/${ticketId}`)).json()) as { ticket: { status: string; resolution_image_url: string | null } };
  expect(finalTicket.ticket.status).toBe("In Progress");
  expect(finalTicket.ticket.resolution_image_url).toBeNull();
  await staffContext.close();
});
