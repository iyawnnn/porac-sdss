# Specification: multiple photo evidence per report

**Status: final specification awaiting owner approval and outside confirmation (§14). Not queued, not implemented.** This document changes no behavior and does not make the feature part of the accepted system. `docs/project-status.md` still does not list it; §14 holds the proposed edits to that file and to `.github/ISSUE_DRAFTS/029-deferred-multiple-report-photos.md`, which are drafts only. Video stays out of scope (`030-deferred-video-uploads-out-of-scope.md`).

**Feature.** A citizen attaches one to three still photographs to a report. The first is the mandatory primary photo and the others are optional supporting evidence of the same concern. One submission still creates one report, one pin and one initial ticket.

**Evidence base.** Verified on 2026-12-11/12: code and library sources in this repository; the revised manuscript `WD403_Group09_RevisedManuscript.pdf` (13 Nov 2026), with page numbers read from the printed headers; one read-only `cloudinary.api.usage()` call; and one controlled Cloudinary privacy probe using a synthetic test image, deleted afterwards (§5). No citizen data was read or fetched, and no database, migration or deployment was touched.

**Changes from the 2026-12-11 proposal.**
- D3 is reversed: photo metadata is stripped when a photo is stored, because the probe showed that public originals keep GPS.
- New items: a 10 MiB aggregate request limit, a timeout budget, pre-assigned upload IDs with cleanup of late-finishing uploads, and a complete idempotency protocol.
- Database fields now have named authority and two immutability triggers. The staff-facing name for the report-level distance changes to `max_location_mismatch_m`.
- A manuscript change matrix and draft scope-change texts are added.

---

## 1. Scope and invariants

### 1.1 Approved direction (planning baseline)

1. One to three photos per report. Position 1 is the mandatory primary photo; the others are optional. No video.
2. A normalized `report_attachments` table holds one row per photo.
3. EXIF data, perceptual hash, pin-to-photo distance and integrity flags are stored per attachment.
4. A flag on any attachment also flags the report.
5. The 50 m location-mismatch threshold and the category-aware 24 h temporal screening stay unchanged.
6. Each submission produces exactly one location (the pin), one report and one initial ticket.
7. Reports, ticket relationships, tracking references, permissions and Operational Priority stay unchanged.
8. Submission is idempotent.

### 1.2 Invariants the implementation must keep

| # | Invariant | Enforced by |
| --- | --- | --- |
| I1 | One submission produces at most one report, one ticket (`member_count` 1), one `rate_limit_events` row and one set of notifications | Single transaction; unique `(citizen_id, client_submission_id)`; unit tests |
| I2 | The pin (`reports.geom` at submission, `reports.pin_geom` always) is the report's only location. Photo GPS is evidence only. | Unchanged insert; per-photo `exif_geom` lives only on attachments |
| I3 | Integrity flags never block submission | Unchanged `evidenceCheckFlags` semantics |
| I4 | `priority_index` inputs are severity, age and barangay demand only; photo count has no effect | No change to `scoring.ts`, `severity.ts` or `operational-priority.service.ts` |
| I5 | Grouping, reassignment, referral, rejection, resolution and feedback act on reports and tickets, never on photos | Attachments have an FK to the report only, never to the ticket |
| I6 | Citizens see only their own photos, as `{position, image_url}` | Citizen allowlist test |
| I7 | The public map carries no photos | Existing source-scan guard, extended |
| I8 | Submitted evidence and resolution evidence never mix | Separate tables and columns; no shared write path |
| I9 | Stored photo files carry no EXIF (GPS, device or time) | API re-encoding before upload (§5) |
| I10 | A report's primary-photo columns always equal its position-1 attachment | One insert path, an immutability trigger, and a check query (§6) |

---

## 2. Baseline facts relied on

These facts are condensed from the accepted investigation. Only what the design depends on is kept here.

| Area | Fact |
| --- | --- |
| Form | `ReportForm.tsx`: one `<input type="file" accept="image/*">` with a photo-first gate. `exifr.gps` reads the original file. `browser-image-compression` uses `maxSizeMB: 1`, `maxWidthOrHeight: 1920` and `preserveExif: true`, but EXIF survives only in JPEG output. If compression fails, the original file is sent. Submission is a single `fetch('/api/reports', FormData)` with no retry key. |
| Transport (dev and self-hosted) | `next.config.ts` rewrites `/api/:path*` to the API through Next's http-proxy, streaming the body. `proxy.ts` does not match `/api`, so the 10 MB `proxyClientMaxBodySize` buffer does not apply. `proxyTimeout` defaults to 30 s and is a socket idle timeout. When the client disconnects, the proxy aborts the upstream request, but the Nest handler keeps running and can commit. |
| Transport (production) | The manuscript (p. 79) names Vercel for Next.js and Railway for NestJS. `deployment-readiness.md` says no host is chosen but also mentions Railway. **The request body and timeout limits of the production edge are not verified** (§12, U3). |
| Multipart | `FileInterceptor('image')` sets no multer `limits`, so memory storage buffers the whole file. `ParseFilePipe` enforces 8 MB and a magic-number `jpeg/png/webp` check (Nest 11.1.28 with `file-type`). Guards run before interceptors, so unauthenticated requests are rejected before buffering. |
| Server evidence | `MediaService.extractExif` and `computeDHash` (64-bit dHash, Hamming ≤ 10, 30-day O(n) scan). `evidenceCheckFlags` produces LOCATION_MISMATCH (> 50 m), MISSING_METADATA, TIMESTAMP_ANOMALY (> 3 h future) and STALE_EVIDENCE (> 24 h, four categories plus legacy names). DUPLICATE_IMAGE is written `:<reportId>` and BOUNDARY_FALLBACK `:<name>:<m>`. |
| Storage | `MediaService.uploadImage` uploads to the folder `porac-sdss-nextjs/reports` using the `upload` (public) delivery type and the SDK's default 60 s timeout, and returns `secure_url`. The upload runs **before** the transaction, and assets are orphaned on failure. Resolution photos use the same function and folder. |
| Cloudinary account | Free plan, 25 credits/month, 0.46 used, 1,698 assets, 181 MB. Limits: 10,485,760 bytes per image upload and 25 MP per image. |
| Writers of `reports` | No code updates `image_url`, `image_phash`, `exif_*` or `location_mismatch_m`. Existing UPDATEs: severity screening (`focal-intake.service.ts`), `moderation_*` (`moderation.service.ts`), `ticket_id` (`ticket-grouping.service.ts`, one grouping fixture). PGlite test helpers also update `citizen_severity`, `flags`, `citizen_id` and `created_at`. Location correction never touches `pin_geom` or `exif_geom` (asserted in `ticket-corrections.service.spec.ts`). |
| Latest migration | `api/drizzle/0050_*`; the next file is `0051`. |

**Consumers to change.**
- Citizen report detail (`app/(citizen)/dashboard/reports/[id]/page.tsx`, `ReportImage.tsx`). This page has an uncommitted redesign awaiting approval.
- My Reports cards (`ReportCard.tsx`, `ReportThumbnail.tsx`).
- Staff Ticket Detail `ReportCard` and `ImageLightbox`.
- Flagged Reports (`moderation.service.ts`, `FlaggedRow.tsx`, `FlaggedReviewDrawer.tsx`, `flagText.ts`, `lib/utils/flag-risk.ts`).
- Exports (`api/src/admin/reports.service.ts`).
- Seeds and fixtures (`demo-workflow.ts`, `bulk-demo.ts`, `demo-services.ts`, the direct-SQL fixture inserters, `verify-seed-images.ts`).

**Unchanged.** Admin map popup (primary photo only), Case Closure (resolution photo), public map, and Focal intake (see D7).

---

## 3. Architecture

**A `report_attachments` table, one row per photo. The `reports` evidence columns stay as a write-once copy of the primary photo, matching Appendix H.**
- Photos are validated and analysed in memory.
- They are uploaded to Cloudinary in parallel under pre-assigned IDs with EXIF stripped on storage, then committed in one transaction.
- Any failure deletes every uploaded asset.
- A browser-generated, per-citizen idempotency key turns retries into replays.

No new service, queue, background job, upload session, dependency or authenticated delivery.

| Concern | Decision |
| --- | --- |
| Photo cap | `MAX_REPORT_PHOTOS = 3` in `api/src/contracts/schemas.ts`, mirrored in `lib/utils/validation.ts`. The database enforces `position >= 1` and a unique `(report_id, position)`, but not the 3. |
| Primary photo | Position 1, fixed at submission. Neither citizens nor staff can add, remove or reorder photos afterwards. |
| Location | The pin is the only location. The form prefills it from the first photo (in order) whose GPS falls inside Porac, and the citizen confirms or moves it. |
| Per-photo evidence | Each attachment stores `image_phash`, `exif_captured_at`, `exif_data`, `exif_geom`, `location_mismatch_m` (pin to that photo) and `flags`. |
| Report flags | `reports.flags` = report-only codes (`BOUNDARY_FALLBACK:*`) ∪ the deduplicated union of attachment codes. Any photo that trips a check flags the report (D1). |
| Report-level distance | `reports.location_mismatch_m` = the **largest** attachment distance. Staff APIs expose it as `max_location_mismatch_m` and never present it as the primary photo's distance (D2). |
| Duplicates | Each new photo's dHash is scanned against `report_attachments` (last 30 days, Hamming ≤ 10) and flags that attachment `DUPLICATE_IMAGE:<matchedReportId>`. Photos in the same submission are not compared with each other for this flag. Byte-identical files in one request are rejected with a 400 (D6). |
| Storage privacy | The API auto-rotates and re-encodes report and resolution photos without metadata. Cloudinary retains the 4096 px limit and public `upload` delivery type (D3, §5). |
| Idempotency | Optional `client_submission_id` (UUID) with a unique partial index on `(citizen_id, client_submission_id)`. A replay returns the stored result before the rate limit, uploads or notifications run (D4, §4.5). |
| Transition | The new repeated field `images` (1–3) is accepted, and the legacy single `image` field is accepted for one release. Staff report objects carry both `max_location_mismatch_m` and the deprecated `location_mismatch_m` for the same release (D11). |
| Read fallback | A report with no attachment rows (inserted by an old build during rollout, or a direct-SQL fixture) reads as `[{position: 1, …primary columns}]`. |

Rejected alternatives (kept from the proposal):
- Array columns or `jsonb` on `reports`: no typed geometry, fragile parallel arrays.
- Direct-to-Cloudinary signed uploads: the server must re-download every asset to re-extract EXIF, and abandoned sessions need a sweeper job. Revisit only if real uploads hit timeouts.
- Dropping the primary copy on `reports`: breaks every consumer and diverges from Appendix H.
- Authenticated delivery: rejected for the reasons in §5.

---

## 4. Upload limits, timeouts and failure handling

### 4.1 Limits

| Layer | Limit | Enforcement | Result |
| --- | --- | --- | --- |
| Browser, per photo | Compressed to ≤ 1 MB and ≤ 1920 px (unchanged). If compression fails, the original is used only if ≤ 8 MB. | `ReportForm.tsx` | Inline per-photo error |
| Browser, aggregate | Sum of the files to be sent ≤ 10 MiB | Pre-submit check | "These photos are too large together. Remove one or retake at a lower resolution." |
| API, request envelope | `Content-Length` ≤ 10.5 MiB (10 MiB of files + 0.5 MiB for fields and boundaries) when the header is present | Small route-scoped Express middleware on `POST /reports`, registered in `ReportsModule.configure`. It runs before guards and multer, so nothing is buffered. | 413 |
| API, multer | `files: 3`, `fileSize: 8 MB`, `fields: 12`, `fieldSize: 16 KB`, `parts: 20` | `FilesInterceptor` options | 413 for file size; 400 for count, unexpected field or parts |
| API, aggregate (authoritative) | Sum of `file.size` ≤ 10 MiB | Controller, right after multer. This covers chunked requests without `Content-Length`, whose worst-case buffering is bounded by multer at 3 × 8 MB = 24 MB. | 413 |
| API, per photo | Magic-number `jpeg/png/webp`; header-only `sharp().metadata()` ≤ 25 MP; `sharp` with `limitInputPixels: 25e6` for the dHash | `ParseFilePipe` and `MediaService` | 400 naming the photo. This also fixes today's generic 500 on photos over 25 MP. |
| Cloudinary | 10 MB per image, 25 MP | Already below both because of the 8 MB and 25 MP checks | n/a |
| Production edge | Must accept a body ≥ 10.5 MiB on `POST /api/reports` and allow the server time budget below | **Deployment verification item** (U3), recorded in `deployment-readiness.md` | n/a |

**Why 10 MiB.** It matches Cloudinary's per-image ceiling and Next's own 10 MB default buffer for matched routes. Three typical compressed photos are about 3 MB, well under it. The limit also caps the worst-case body at the size today's single-photo path already allows (one 8 MB original plus fields). A missing `Content-Length` is not rejected with a 411 because a proxy may re-chunk the body; the post-multer sum check is the authority.

### 4.2 Timeout budget

The server must send its response within the 30 s idle window. While the client streams the body, bytes are flowing and the connection is not idle, so a slow uplink does not count against the budget.

| Phase (after the body is received) | Bound | Mechanism |
| --- | --- | --- |
| Validation, rate-limit check, containment | about 0.5 s | Existing queries |
| EXIF, pixel check, dHash for each photo | ≤ 2 s total | In memory; pixel-capped `sharp` |
| Duplicate scan | ≤ 0.5 s | Indexed 30-day window |
| Parallel Cloudinary uploads | ≤ 15 s | `timeout: 15000` passed to each `upload_stream` call; `Promise.allSettled` |
| Transaction | ≤ 5 s | `SET LOCAL statement_timeout = '5s'` inside the submission transaction |
| **Worst case** | **about 23 s** | Below the 30 s idle timeout. `experimental.proxyTimeout` stays at its default (D10). |

The browser sets no fetch timeout of its own, since a client-side abort would only add ambiguous outcomes. It shows "Uploading photos…" until the request settles.

### 4.3 Upload identity and cleanup

1. Before any upload, the server assigns each photo a random `public_id`: `porac-sdss-nextjs/reports/<crypto.randomUUID()>`. Every attempt gets new IDs.
2. Each upload passes `{ public_id, overwrite: false, resource_type: 'image', timeout: 15000, transformation: [{ width: 4096, height: 4096, crop: 'limit' }] }`.
3. `MediaService.uploadImage` returns `{ url, publicId }`. The new `MediaService.destroyImages(publicIds)` runs best-effort `uploader.destroy` calls in parallel and logs `report_upload_cleanup_failed` with the public IDs only (no citizen data).
4. **Late-finishing uploads.** When the SDK times out, Cloudinary may still store the asset afterwards. Because the ID was assigned in advance, the server destroys it right away. For any ID whose upload timed out, it also schedules one in-process retry (`setTimeout(…, 60_000).unref()`) that destroys it again.
5. **Process crash.** If the process dies between upload and commit, no cleanup runs and the asset is orphaned. CP9 adds an optional, owner-run, read-only reconciliation script that lists folder assets not referenced by any `report_attachments.storage_public_id`, `reports.image_url` or resolution URL. It deletes nothing without a separate approval.

### 4.4 Failure matrix (server)

| Failure | Detected at | Server action | Response | Persisted |
| --- | --- | --- | --- | --- |
| Invalid fields, file count, type, size, pixels or aggregate | Before upload | None | 400 or 413 | Nothing |
| Key already committed (replay) | Step 3, before upload | Rebuild response | 200 | Nothing new |
| Rate limit, outside the municipality | Before upload | None | 429 or 400 (unchanged) | Nothing |
| One or more uploads fail or time out | `allSettled` | Destroy **all** assigned IDs, including failed ones; schedule the 60 s retry for timed-out ones | 503 "We couldn't save your photos. Your report was not submitted. Please try again." | Nothing (orphans only if destroy fails, which is logged) |
| Unique violation on `(citizen_id, client_submission_id)` (concurrent twin) | INSERT, which blocks until the twin commits | Roll back the transaction, destroy own assets, `SELECT` the winner | 200 with the winner's result | The winner only |
| Any other database error | Transaction | Roll back, destroy all assets, rethrow | 500 (generic) | Nothing |
| Statement timeout | Transaction | Same as any other database error | 500 | Nothing |
| Client disconnects mid-request | Proxy aborts upstream | Handler continues to commit or fail as normal | Lost | Whatever the handler completed |
| Post-commit work fails (Hazard Information trigger, priority recalculation) | After commit | Unchanged: logged; the report stands | 201, or 500 if an awaited step throws | Report committed; a retry with the same key replays |

### 4.5 Idempotency protocol

**Browser (`ReportForm.tsx`):**
1. Build a fingerprint from the fields sent (title, description, category, severity, lat, lng) plus, for each file in order, its original name, original `lastModified`, sent `size` and sent `type`.
2. When Submit is pressed, reuse the stored key if the fingerprint is unchanged; otherwise generate `crypto.randomUUID()` and store the new fingerprint–key pair in component state.
3. Network errors, 5xx responses and 503 keep the pair, and the form shows "Try again". 4xx responses also keep it; any edit the citizen makes changes the fingerprint and therefore the key.
4. On 200 or 201 the pair is cleared and the form navigates to the report as today.
5. The key is held in memory only. After a page reload, the citizen must re-pick photos and a new key is generated. If the lost attempt had committed, the new report is flagged `DUPLICATE_IMAGE` against the first one, so staff can see it. This is documented and accepted; persisting the key is not worth the complexity.

**Server:**
1. `client_submission_id` is optional and must be a canonical lowercase UUID. If it is absent, the request is processed as today with no replay protection; this covers old clients.
2. The key is looked up by `(citizen_id, key)` before the rate limit, uploads or notifications. A hit returns `200` with `{reportId, trackingReference, ticketId, barangay, assignedOffice, needsReview}` rebuilt from the stored report and ticket.
3. A concurrent twin loses on the unique index, as described in §4.4.
4. A replayed key always returns the original report, even if the payload differs. The key identifies one form attempt per citizen. A guessed key could only replay that same citizen's own report to that citizen.

---

## 5. Cloudinary privacy

### 5.1 Probe method (controlled, no citizen data)

`sharp` generated a synthetic 1200×800 JPEG locally with fake EXIF: GPS 1.23456, 100.65432 (a point far from Porac), Make `PORAC-PRIVACY-TEST` and Orientation 6.
- It was uploaded with the project's credentials to an isolated folder `porac-sdss-privacy-test`, under several options.
- Each delivery URL was fetched without credentials, and the response was parsed with `exifr`.
- Every test asset was destroyed afterwards, and a follow-up listing confirmed 0 remaining.
- The script lives in the session scratchpad and is not committed.

### 5.2 Results

| Case | Unauthenticated fetch | EXIF in response |
| --- | --- | --- |
| Public `upload` original (today's delivery) | 200 | **GPS, Make and Orientation intact** |
| Delivery transformations (`c_fill` thumbnail with `f_auto,q_auto`; `f_auto,q_auto`; `e_grayscale`) | 200 | Stripped; image auto-rotated |
| Arbitrary unsigned transformation | 200 (strict transformations are off) | Stripped |
| **Incoming transformation at upload** (`width/height 4096, crop: limit`), stored original | 200 | **Stripped; rotation applied** |
| `authenticated` type: the `secure_url` the SDK returns | 200 (it is a permanent signed link) | **Intact** |
| `authenticated` type: `/upload/` path | 404 | n/a |
| `authenticated` type: unsigned transformation | 401 | n/a |
| `authenticated` type: signed thumbnail | 200 | Stripped |
| Local `sharp().rotate().jpeg()` before upload | n/a | Stripped (re-encodes in the API) |

**Browser acceptance correction.** Three small browser-compressed JPEGs retained GPS and device tags on delivery. The original probe included an orientation tag that forced processing. Cloudinary can pass an already-small image through unchanged, so the incoming transformation alone cannot enforce I9.

### 5.3 Conclusions

1. **Exposure today.** Every report photo's public URL serves the original with the citizen's GPS, device make and model, and capture time to anyone who holds the URL. That includes copies in logs, browser history, screenshots or forwarded links. Hiding URLs from the public map does not remove this exposure. Resolution photos expose staff device metadata to citizens through Case Closure in the same way.
2. **The API strips metadata before upload.** Report EXIF and dHash are read from the received bytes. Sharp then applies orientation and re-encodes each report or resolution photo in its original JPEG, PNG or WebP format without EXIF, XMP or IPTC. All photos must decode before any upload starts. The incoming transformation in §4.3 remains a second layer.
3. **Authenticated delivery is not needed and does not help on this plan.** The returned `secure_url` is itself a permanent bearer link with EXIF intact; expiring token auth is not available on the Free plan; and it breaks the `/upload/` thumbnail rewrite. Bearer-link exposure of the *image itself* remains, as it does today. The image is evidence that the citizen and authorized staff already see, and the random `public_id` makes the URL unguessable.
4. **The stored photo is no longer byte-identical to what the citizen sent.** Nothing re-hashes stored files: duplicate detection uses the hash stored in the database, computed from the received buffer. The submitted metadata is preserved in `exif_data`.
5. **Existing assets keep their EXIF.** Replacing them with locally stripped copies touches production media and remains a separate owner decision (D13). Whether old versioned URLs serve the replaced file after invalidation was not verified.
6. **Unsigned transformations are open.** Anyone holding a URL can request derivatives, which consumes transformation credits. This is an existing cost risk, not a privacy risk, because derivatives strip EXIF. Enabling strict transformations would break the dynamic thumbnail, so it stays out of scope and is recorded in §13.

---

## 6. Data model and consistency

### 6.1 ERD

```
TICKETS 1 ──< REPORTS 1 ──< REPORT_ATTACHMENTS      (1..3 per report; position 1 = primary)
CITIZENS 1 ──< REPORTS                               unique (citizen_id, client_submission_id) where not null
```

### 6.2 `report_attachments` (new)

Inserts use raw PG because of `exif_geom`; Drizzle models the non-geometry columns, as it does for `reports`.

| Column | Type | Null | Notes |
| --- | --- | --- | --- |
| `id` | serial PK | no | |
| `report_id` | integer FK → `reports(id)`, NO ACTION | no | Reports are never deleted. Dev and test `TRUNCATE` lists must include this table (or use `CASCADE`). |
| `position` | smallint | no | `CHECK (position >= 1)`, `UNIQUE (report_id, position)`; 1 = primary |
| `image_url` | text | no | Cloudinary `secure_url` of the EXIF-stripped stored copy |
| `storage_public_id` | text | yes | For cleanup. Backfilled from the URL where parseable; null for non-Cloudinary demo URLs. |
| `image_phash` | text | yes | 16-hex dHash of the received photo; null if it could not be decoded |
| `exif_captured_at` | timestamptz | yes | Usable `DateTimeOriginal` (existing parser) |
| `exif_data` | jsonb | yes | Same shape as `reports.exif_data`; staff-only |
| `exif_geom` | geometry(Point, 4326) | yes | Photo GPS; evidence only, never a report location |
| `location_mismatch_m` | real | yes | Distance from the original pin to this photo's GPS |
| `flags` | text[] | no, default `'{}'` | `LOCATION_MISMATCH`, `MISSING_METADATA`, `STALE_EVIDENCE`, `TIMESTAMP_ANOMALY`, `DUPLICATE_IMAGE:<reportId>`; never `BOUNDARY_FALLBACK` |
| `created_at` | timestamptz | no, default `now()` | |

**Index:** `(created_at) WHERE image_phash IS NOT NULL`, for the 30-day scan. No spatial index, because the table is never queried spatially.

**Immutability:** a `BEFORE UPDATE OR DELETE` row trigger raises an error, following the 0047 audit pattern. `TRUNCATE` stays allowed for dev and test resets, and nothing writes attachments after insert.

### 6.3 `reports` changes

| Column | Change |
| --- | --- |
| `client_submission_id uuid NULL` | **New.** Unique partial index `(citizen_id, client_submission_id) WHERE client_submission_id IS NOT NULL`. Never returned by any API. |
| Other columns | No physical change. Their meaning changes as set out in §6.4. |

### 6.4 Field authority

| Field | Authoritative source | Kind | Write rule |
| --- | --- | --- | --- |
| Per-photo URL, hash, EXIF, GPS, distance, flags | `report_attachments` row | Source | Inserted once; immutable |
| `reports.image_url`, `image_phash`, `exif_captured_at`, `exif_data`, `exif_geom` | Position-1 attachment | **Copy** | Written in the same INSERT transaction from the same in-memory object as attachment 1; never updated |
| `reports.location_mismatch_m` | `max(attachment.location_mismatch_m)`, null if all are null | **Report-level aggregate**, not the primary photo's distance | Written once; never updated. Staff APIs name it `max_location_mismatch_m`, and the export header becomes `Max Photo Location Mismatch (m)`. |
| `reports.flags` | Report-only codes ∪ union of attachment codes | Report-level aggregate | Written once at submission. Not trigger-guarded, because PGlite test helpers set it. |
| `reports.moderation_*`, severity screening, `ticket_id` | `reports` | Source (unchanged) | Existing services only |
| `reports.geom`, `pin_geom` | `reports` | Source (unchanged) | Unchanged |
| `reports.client_submission_id` | `reports` | Source | Written once |

**Preventing drift:**
1. **A single write path.** `ReportsService.submit` computes one `attachments[]` array and derives the report copy and aggregates from it with a pure helper, `deriveReportEvidence(attachments, reportOnlyFlags)`. The helper gets its own unit tests: one photo reproduces today's values; with three photos the max, union and position-1 copy are correct.
2. **A `reports` immutability trigger.** A `BEFORE UPDATE` trigger raises an error if `image_url`, `image_phash`, `exif_captured_at`, `exif_data`, `exif_geom`, `location_mismatch_m` or `client_submission_id` would change (`IS DISTINCT FROM`). Every existing UPDATE listed in §2 avoids these columns, so it keeps working.
3. **A check query**, used by `0051_report_attachments.check.sql` and reused in tests. It returns violations for:
   - a report without a position-1 attachment (excluding rows created after migration by an old build; see the rollout notes);
   - a mismatch between the copy columns and position 1;
   - a `location_mismatch_m` that differs from the attachment max;
   - an attachment flag missing from `reports.flags`;
   - attachment positions that are not contiguous starting at 1.
4. **No cross-table deferred constraint.** A deferred constraint would break direct-SQL fixtures and old builds inserting during rollout; the read fallback covers those rows instead.

### 6.5 Migration `0051_report_attachments`

Files: `api/drizzle/0051_report_attachments.sql` and `.check.sql`, the runner `pnpm --prefix api migrate:report-attachments`, the Drizzle schema, and the `docs/database.md` table entry plus the fresh-database sequence. All follow the 0046 pattern.

1. One transaction with bounded `lock_timeout` and `statement_timeout`, as in 0046.
2. `CREATE TABLE IF NOT EXISTS report_attachments`, the index, both triggers (`CREATE OR REPLACE FUNCTION` and `DROP TRIGGER IF EXISTS` / `CREATE TRIGGER`), `ALTER TABLE reports ADD COLUMN IF NOT EXISTS client_submission_id uuid`, and its unique partial index.
3. **Backfill.** `INSERT … SELECT … WHERE NOT EXISTS` inserts one position-1 row per report from the report's own columns:
   - `storage_public_id` is parsed with `/upload/(?:v\d+/)?(.+)\.\w+$`, else null;
   - `flags` = the report's flags minus `BOUNDARY_FALLBACK:*`;
   - `created_at` = the report's `created_at`.
4. **Repeat-safe.** A re-run inserts only missing rows. The owner re-runs it once after the API deploy to backfill any reports an old build inserted during the rollout window.
5. The migration never updates `reports` rows and never touches audit, history or tickets.
6. The check refuses if any report lacks exactly one position-1 row, or if any violation from §6.4 is found.
7. **Tests:**
   - full-chain PGlite group: first run and repeat run on empty and populated starts, plus injected-failure rollback;
   - trigger tests (allowed UPDATEs pass; guarded columns and attachment UPDATE/DELETE fail; TRUNCATE passes);
   - `test:fresh-database`;
   - `test:permissions` stays green.

Agents do not run this against any real database. Applying it is owner-operated, with a Neon backup branch first.

### 6.6 Rollout, compatibility and rollback

**Order:** migrate → deploy the API → re-run the migration (backfill) → deploy the web app.

| Combination | Behavior |
| --- | --- |
| Old API on the new schema | Works. It ignores the table, its inserts never hit the UPDATE trigger, and its new reports read through the fallback until the backfill re-run. |
| New API, old web client | Works through the `image` alias. Staff pages read the deprecated `location_mismatch_m`. |
| New web client, old API | Fails, because `images` is an unexpected field. This is why the API deploys first. |
| Application rollback | Safe. The copy columns on `reports` are complete, and photos 2–3 are kept but invisible to old code. |
| Schema rollback | None (project convention). Dropping the table would lose supporting photos. The triggers can be dropped by a reviewed follow-up if ever needed. |

**Seeds and fixtures.** Service-based demo submissions pass photo arrays: most stay single-photo, and one demo report uses three. Direct-SQL fixtures keep working through the fallback; giving them attachment rows is optional. `verify-seed-images.ts` also checks attachments. `DemoMediaService` implements the new `uploadImage` return shape and `destroyImages`.

---

## 7. API specification

### 7.1 `POST /reports` (citizen session, multipart/form-data)

| Field | Rule |
| --- | --- |
| `title`, `description`, `category`, `citizen_severity`, `lat`, `lng` | Unchanged (`reportSchema`) |
| `images` | 1 to `MAX_REPORT_PHOTOS` files in order; the first is primary. Limits are in §4.1. |
| `image` | Legacy alias: exactly one file, accepted only when `images` is absent. Removed one release later. |
| `client_submission_id` | Optional canonical lowercase UUID |

| Outcome | Status | Body or copy |
| --- | --- | --- |
| Created | 201 | `{ reportId, trackingReference, ticketId, barangay, assignedOffice, needsReview }` (unchanged) |
| Replay | 200 | Same body, rebuilt from the stored report |
| No photo | 400 | "Attach at least one photo." |
| More than 3 files, both `image` and `images`, or an unexpected file field | 400 | "You can attach up to 3 photos." |
| File over 8 MB, aggregate over 10 MiB, or envelope over 10.5 MiB | 413 | "These photos are too large. Each photo must be under 8 MB and all photos under 10 MB together." |
| Wrong type or corrupt header | 400 | "Photo N isn't a supported image (JPG, PNG or WebP)." |
| Over 25 MP | 400 | "Photo N is too large. Please choose a smaller photo." |
| Byte-identical files | 400 | "The same photo was attached more than once." |
| Field validation, outside the municipality, rate limited | 400 / 400 / 429 | Unchanged; one submission counts as one rate-limit event |
| Storage failed or timed out | 503 | §4.4 |
| Unexpected | 500 | Generic; assets already destroyed best-effort |

### 7.2 Read endpoints

| Endpoint | Change |
| --- | --- |
| `GET /reports/mine/:id` | Adds `attachments: { position, image_url }[]`, ordered by position. **Only those two fields.** `image_url` (primary) is kept. |
| `GET /reports/mine`, `/reports/mine/page` | Add `photo_count`; `image_url` stays the primary photo. |
| `GET /admin/tickets/:id` | Each report gains `attachments: { id, position, image_url, exif_captured_at, exif_data, location_mismatch_m, flags }[]` and `max_location_mismatch_m`. The deprecated `location_mismatch_m` stays for one release. Office scoping is unchanged. |
| Flagged list and drawer (`moderation.service.ts`) | Same attachment array in the drawer; rows add `photo_count`; same naming as above. |
| `GET /admin/tickets/geo` | Unchanged (primary photo) |
| CSV exports | `Max Photo Location Mismatch (m)` (renamed) and `Photo Count` (new). Still no URLs. |
| Public map | Unchanged; must never gain photo fields |

---

## 8. Submission flow

```
Browser                                       API  POST /reports
choose 1–3 photos: GPS from original,         0  Content-Length ≤ 10.5 MiB (if present)   → 413
  compress ≤1 MB/1920 px, reject HEIC         1  CitizenSessionGuard
  that can't be decoded; sum ≤ 10 MiB         2  multer limits; ParseFilePipe per file     → 400/413
pin (prefill from first in-bounds GPS)        3  sum ≤ 10 MiB; fields; 1..3; identical-bytes; ≤ 25 MP
details → Submit                              4  key? SELECT (citizen, key) → hit: 200 replay
key = reuse if fingerprint unchanged,         5  rate limit (unchanged)                    → 429
      else crypto.randomUUID()                6  barangay containment (unchanged)          → 400
POST multipart (images[], fields, key) ─────▶ 7  per photo: EXIF + dHash; flags vs pin
                                              8  30-day dHash scan on report_attachments
                                              9  deriveReportEvidence (copy, max, union)
                                              10 assign public_ids; upload in parallel (15 s, strip EXIF)
                                                   any failure → destroy all (+60 s retry for timeouts) → 503
                                              11 BEGIN; SET LOCAL statement_timeout 5s; rate-limit event,
                                                   ticket, report (copy, aggregates, key), attachments 1..n,
                                                   notifications; COMMIT
                                                   unique(key) → rollback, destroy own, SELECT winner → 200
                                                   other error → rollback, destroy all → 500
                                              12 post-commit: Hazard Information (not awaited), priority recalc
◀──────────────────────────────────── 201/200
network error / 5xx / 503 → keep key, "Try again" → retry replays or creates exactly once
```

---

## 9. Edge-case matrix

FE = frontend; BE = backend; State = what is persisted. Tests: U = API unit, M = migration harness, P = targeted Playwright, F = frontend type-check/lint plus manual check.

| # | Case | FE | BE | State | Tests |
| --- | --- | --- | --- | --- | --- |
| 1 | Zero photos | Submit disabled; map gated | 400 | Nothing | U, P |
| 2 | One photo | As today | Same flags and values as today | 1 report, 1 ticket, 1 attachment; copy = attachment | U (parity) |
| 3 | Three photos | Three tiles, "3 of 3", add tile hidden | Per-photo checks, union flags, max distance | 1 report, 1 ticket, 3 attachments | U, P |
| 4 | Four or more selected | Only free slots are filled; "Only 3 photos can be attached." | `LIMIT_FILE_COUNT` → 400 if sent anyway | Nothing | U, F |
| 5 | Both `image` and `images` | n/a | 400 | Nothing | U |
| 6 | Same file chosen twice | Blocked (name+size+lastModified, else byte compare) | Byte-identical → 400 | Nothing | U, F |
| 7 | Two similar shots of one scene | Allowed | No in-submission `DUPLICATE_IMAGE` | Both stored | U |
| 8 | Photo matches another report | `needsReview` only | Attachment `DUPLICATE_IMAGE:<id>`; report gets the code | Flags on attachment and report | U, P |
| 9 | Resubmission after a reload loses the key | n/a | New report flagged `DUPLICATE_IMAGE` against the first | 2 reports, second flagged | U |
| 10 | Photos disagree on GPS (one ≤ 50 m, one > 50 m) | Pin from first in-bounds GPS; warning naming the far photo | Far photo `LOCATION_MISMATCH`; report flagged; `max_location_mismatch_m` = the larger distance | Per-photo distances | U, P |
| 11 | No photo has GPS | Manual-pin notice | No location judgment (p. 42) | `exif_geom` null | U |
| 12 | Only photo 2 has GPS | Pin prefilled, labelled "Set from photo 2's location" | Photo 1 gets no location judgment | | U, F |
| 13 | One photo's GPS is outside Porac | "Photo location is outside Porac"; pin not set from it | Pin containment decides acceptance; distance stored and may flag | | U, F |
| 14 | Primary removed before submit | Next photo becomes primary. If the pin came from the removed photo and was not moved by hand, re-prefill; otherwise keep it. | n/a | n/a | F |
| 15 | "Make main photo" | Reorders; same pin rule as #14 | Positions follow the order sent | | F, U |
| 16 | Change primary after submission | Not offered | No route; attachment trigger blocks UPDATE | Immutable | U, M |
| 17 | One photo has no capture time | n/a | That attachment `MISSING_METADATA`; report flagged | | U |
| 18 | Fresh primary, stale photo 2 (flood category) | n/a | Photo 2 `STALE_EVIDENCE`; report flagged | | U |
| 19 | Future capture time | n/a | `TIMESTAMP_ANOMALY` on that photo; not used for staleness | | U |
| 20 | Non-image or renamed file | Blocked by type | Magic-number 400 naming the photo | Nothing | U |
| 21 | Corrupt image that passes the magic-number check | Compression fails → original if ≤ 8 MB | Changed from a possible provider 503 to a position-specific 400 if Sharp cannot decode the pixels | No upload or writes | U |
| 22 | Over 8 MB after compression fails | Plain message | 413 | Nothing | U, F |
| 23 | Aggregate over 10 MiB | Plain message before sending | 413 (header or post-multer) | Nothing | U, F |
| 24 | No `Content-Length` (chunked) | n/a | Post-multer sum check | Bounded at 24 MB buffered | U |
| 25 | Over 25 MP | Usually downscaled by compression | 400 before upload | Nothing | U |
| 26 | HEIC on iOS Safari | iOS converts to JPEG at pick time | Normal | | Manual device check |
| 27 | HEIC on desktop or Android Chrome | "This photo format (HEIC) isn't supported. Choose Most Compatible in camera settings, or share the photo as JPG." | Would be 400 | Nothing | F |
| 28 | PNG or WebP photo | Compressed output loses EXIF (as today) | `MISSING_METADATA` for that photo | | U |
| 29 | Cloudinary fails on photo 2 of 3 | 503 copy; key kept | Destroy all three IDs | Nothing | U |
| 30 | Upload times out but completes later on Cloudinary | 503 copy | Immediate destroy plus 60 s retry on that ID | Nothing (unless the process dies; CP9) | U (fake timers) |
| 31 | Transaction fails after uploads | Generic retry copy | Destroy all; 500 | Nothing | U |
| 32 | Statement timeout in the transaction | Same | Same | Nothing | U |
| 33 | Destroy itself fails | n/a | Logged with public IDs only | Orphan asset (CP9 lists it) | U |
| 34 | Double-click | Button disabled (existing); same key | Replay or twin rule | 1 report | U, F |
| 35 | Response lost after commit | "Try again" with the same key | 200 replay; no new rate-limit event or notifications | 1 report | U |
| 36 | Post-commit step throws (500) | "Try again" | Replay returns the committed report | 1 report | U |
| 37 | Two concurrent requests with the same key | n/a | Loser: unique violation → rollback, destroy, 200 with winner | 1 report, 1 rate-limit event | U, M (index) |
| 38 | Same key, different citizen | n/a | Independent | 2 reports | U |
| 39 | Same key, different payload | Cannot happen from the form | Returns the original report | 1 report | U |
| 40 | No key (old client) | n/a | Processed as today | | U |
| 41 | Rate limit with 3 photos | 429 copy | Checked before upload; nothing uploaded | | U |
| 42 | Replay after the rate-limit window is used up | Success | Replay is answered before the rate-limit check | No new event | U |
| 43 | Pin outside the municipality | Existing copy | Rejected before upload | | U |
| 44 | Legacy single-photo report | One photo | Backfilled position-1 row | Report row unchanged | M, U |
| 45 | Report inserted by an old build after migration | One photo | Read fallback; backfill re-run adds the row | | U, M |
| 46 | Someone tries to change `reports.image_url` or `location_mismatch_m` | n/a | Trigger error | Unchanged | M |
| 47 | Existing moderation, screening, grouping or test-helper UPDATEs | Unchanged | Pass the trigger | | M, existing U |
| 48 | Another citizen requests the detail | 404 (unchanged) | `citizen_id` predicate | | U, permissions harness |
| 49 | Public map | No photos | Guard extended to attachments | | U, P |
| 50 | Staff outside the ticket's office | 403/404 (unchanged) | Attachments only through scoped report queries | | Permissions harness |
| 51 | Merge, remove, regroup | Gallery follows the report | FK to the report; nothing copied | `member_count` and priority unchanged | U |
| 52 | Staff review or quarantine | Drawer shows every photo with its own flags and EXIF | Report-level moderation (unchanged) | | U, P |
| 53 | Rejection, resolution, feedback, dispute | Unchanged | Unchanged; resolution photo separate | Photos kept | Existing |
| 54 | Slow uplink (3 MB at about 1 Mbps ≈ 25 s) | "Uploading photos…" | Streaming body is not idle; processing ≤ 23 s | | Manual throttled check |
| 55 | Stored photo is fetched by URL | Displays upright | Stored copy has no EXIF | | Owner-run probe (CP1) |

---

## 10. Security and privacy requirements

1. The server re-extracts EXIF and the hash for every photo from the received buffer and never trusts client metadata.
2. Every multipart request is bounded (§4.1). No path buffers an unbounded body.
3. Pixel bombs are rejected before decode or upload.
4. The API re-encodes all photos without EXIF, XMP or IPTC before upload (I9). Never send original bytes on decode failure. Cloudinary retains its incoming size limit as a second layer. Extracted metadata lives only in staff-visible columns.
5. Citizens receive only `{position, image_url}` for their own reports. EXIF, hash, flags, public ID, distances and the idempotency key are never sent to citizens (allowlist test).
6. The public map never carries photos (source-scan guard extended to `report_attachments`).
7. Staff see attachments only through already office-scoped report queries. There are no new routes and no permission changes; `route-policy.json` gets response-shape confirmations only.
8. Flags stay non-blocking and staff-only; the citizen sees `needsReview`.
9. Submitted evidence and resolution evidence stay separate.
10. Attachments and the primary-copy columns are immutable (triggers). No update or delete endpoint exists.
11. Logs contain public IDs only, never citizen identifiers or coordinates.
12. Submission creates no audit event, as today. Staff actions stay audited as now.

---

## 11. Affected interfaces

**Citizen:**
- **Report Hazard, step 1 "Photos"** (`ReportForm.tsx`):
  - the input becomes `multiple`;
  - one compact list of up to three rows (48 px thumbnail, truncated file name, location status), each with an inline remove button and an options menu holding Replace photo and Make main photo;
  - "Main" on position 1, the attached count in the step header, an "Add photos" row while fewer than three are attached, and a dropzone (choose or drop) when none are;
  - processing state, error and location status per photo; one place-the-pin line while nothing is pinned, and one combined 50 m warning;
  - the gate opens on the first photo;
  - copy: "Up to 3 photos. The first is the main photo.";
  - the review row reads "Photos: N attached";
  - while submitting: "Uploading photos…".
- **Report detail:**
  - the primary photo is shown full-bleed and uncropped; with several photos, overlaid Previous/Next arrows and an "n / N" counter page through them, and the full-screen viewer stays;
  - **builds on the uncommitted detail-page redesign, so it starts only after that is approved and committed.**
- **My Reports cards:** primary thumbnail with a "+N" badge.

**Staff:**
- **Ticket Detail:** a gallery per report, with a per-photo metadata line (location, capture time, make and model, distance from the pin) and per-photo flag badges. The report-level label reads "Largest photo distance from pin".
- **Flagged Reports:**
  - each row shows the primary thumbnail plus a count;
  - the drawer lists every photo with its own explanations, such as "Photo 2: 81 m from the pin" or "Photo 3: captured 30 h before submission";
  - `flagText.ts` takes an attachment.
- **Exports:** the renamed distance column plus `Photo Count`.
- **Unchanged:** admin map popup, resolve dialog, Case Closure, Focal intake (D7).

---

## 12. Decisions and unresolved requirements

### 12.1 Final recommendations (D1–D12)

| ID | Decision | Final recommendation | Why |
| --- | --- | --- | --- |
| D1 | Report flag aggregation | **Union.** Any photo's flag also flags the report; the attachment identifies which photo. | Closes the "fresh photo first, stale photo second" bypass and fits the existing filter, queue and export |
| D2 | Report-level distance | **Max**, exposed as `max_location_mismatch_m` and labelled as the largest photo distance; per-photo distances only from attachments | Keeps "LOCATION_MISMATCH ⇔ max > 50 m" true and avoids mistaking it for the primary photo's distance |
| D3 | Cloudinary privacy | **Strip metadata in the API** for all new report and resolution photos and retain the incoming size limit and public `upload` delivery | Probe and browser evidence (§5) |
| D4 | Idempotency | **Include now**: browser key tied to the payload fingerprint; unique index; replay before rate limit, uploads and notifications | Multiple photos make lost responses likelier; duplicates would create tickets |
| D5 | Size limits | **8 MB per file, 10 MiB aggregate, 25 MP per photo** | Fits Cloudinary and keeps today's worst case |
| D6 | Near-duplicates within one submission | **Allow, no flag**; byte-identical → 400 (blocked in the browser first) | Two shots of one scene are normal |
| D7 | Photos in Focal intake | **No change in this feature.** The pre-existing Appendix I gap goes to U5. | Keeps scope; data visibility is a separate decision |
| D8 | Photo Count and "+N" | **Yes**: export column, citizen card badge, flagged-row count | Small and useful |
| D9 | HEIC outside Safari | **Clear rejection message**, no decoder dependency | iOS converts automatically; a decoder adds 1–3 MB |
| D10 | Proxy timeout | **Keep the default 30 s idle timeout**; server budget about 23 s worst case (§4.2) | No configuration drift; bounded work |
| D11 | Legacy fields | `image` alias and the staff `location_mismatch_m` alias **for one release**; removal tracked as a follow-up issue | Safe API-first rollout |
| D12 | Manuscript order | **Adviser accepts the required revisions (§13) before CP3** (multi-photo code). CP1 (privacy hardening) may proceed earlier with owner approval because it changes no manuscript-described behavior. | Avoids a panel mismatch |

New owner decisions surfaced in this pass:

| ID | Decision | Recommendation |
| --- | --- | --- |
| D13 | Existing Cloudinary assets that keep EXIF | Separate, owner-approved, one-time re-upload-in-place script, run only after a backup decision. Not part of this feature and not authorized now. |
| D14 | Removal date for the D11 aliases | The release after the web deploy, as a tracked issue |

### 12.2 Requirements that remain unresolved

| ID | Item | Who resolves it |
| --- | --- | --- |
| U1 | **No documented MEO or MDRRMO request exists.** Draft 029 requires "evidence that one photo is actually insufficient". Either obtain a written statement from MEO/MDRRMO (or the designated MDRRMO/QRT Focal personnel), or record the feature explicitly as a researcher-initiated enhancement approved by the adviser. It must not be attributed to stakeholders without evidence. | Owner, adviser, stakeholders |
| U2 | Acceptance of the required manuscript revisions (§13) | Capstone adviser or panel |
| U3 | Production edge limits. The manuscript says Vercel plus Railway, while `deployment-readiness.md` says no host is chosen (a docs inconsistency to fix). The body limit (≥ 10.5 MiB) and timeouts for Vercel external rewrites and the Railway service must be verified with a preview deployment before production. Today's single-photo path already needs up to 8 MB, so this is an existing gap. | Owner (deployment) |
| U4 | Remediating existing assets (D13) | Owner |
| U5 | Appendix I scenario B3 expects Focal staff to see photographic evidence when they open an incoming report. Focal intake detail shows no photo today. The Ticket Detail access path for Focal staff on MEO tickets was not verified. This is a pre-existing manuscript-conformance gap, unrelated to the photo count. | Owner, as a separate issue |
| U6 | Cloudinary plan and retention before production volume (§16) | Owner |

---

## 13. Manuscript change matrix (revised manuscript, 13 Nov 2026)

Page numbers are the printed page numbers. The appendices are unnumbered, so the PDF page is given instead. **Required** means the current text would contradict the implemented behavior. **Recommended** means it is consistent but would be clearer. **None** means no change. The objectives and the overall scope do not change. No threshold, category, role, authority or scoring rule changes.

| # | Section, page | Existing wording | Proposed wording | Level |
| --- | --- | --- | --- | --- |
| M1 | Ch. 1, Evidence Storage and Deployment Architecture, p. 8 | "PORAC-SDSS will store photographic evidence on external media. The report information including the file references will be stored in PostgreSQL." | No change (already allows multiple files) | None |
| M2 | Ch. 1, p. 9 | "…a study-adopted, non-blocking screening tolerance between the original citizen-submitted pin and available photograph EXIF location…" | "…between the original citizen-submitted pin and the available EXIF location of each submitted photograph…" | Recommended |
| M3 | Ch. 1, inputs, p. 25 | "…photographic evidence and available metadata…" | No change | None |
| M4 | Scope, p. 30 | "Citizen reporting will include the report category, description, Citizen-Reported Severity, geotagged location, and photographic evidence." | "…geotagged location, and photographic evidence of one to three photographs." | Recommended |
| M5 | Limitations, pp. 34–35 | "The system will also exclude automated machine-learning image classification, online payments…" | Add: "Photographic evidence will be limited to three still photographs per report; video uploads will not be supported." | Recommended |
| M6 | Requirements, location mismatch, p. 42 | "…will compare the original citizen-submitted location with usable photograph EXIF location data. A distance greater than 50 meters will generate a non-blocking location-mismatch flag for authorized human review, while a distance of 50 meters or less will not. If usable EXIF location data are unavailable, no location-mismatch judgment will be made." | "…will compare the original citizen-submitted location with the usable EXIF location data of each submitted photograph. A distance greater than 50 meters for any photograph will generate a non-blocking location-mismatch flag on that photograph and on the report for authorized human review, while a distance of 50 meters or less will not. When a photograph has no usable EXIF location data, no location-mismatch judgment will be made for that photograph." | **Required** |
| M7 | Requirements, temporal screening, pp. 42–43 | "PORAC-SDSS will apply category-aware temporal integrity screening to photographic evidence. … a photograph captured more than 24 hours before report submission will be flagged as stale evidence … Missing or unusable EXIF capture time will be flagged as missing metadata without inferring staleness, while an implausible future capture time will be flagged separately for review." | "…temporal integrity screening to each submitted photograph. … any photograph captured more than 24 hours before report submission will be flagged as stale evidence … Missing or unusable EXIF capture time on a photograph will be flagged as missing metadata without inferring staleness, while an implausible future capture time will be flagged separately for review. A flag raised on any photograph also flags the report." (Categories and thresholds unchanged.) | **Required** |
| M8 | Table 1, Citizen FR "submit authenticated geotagged incident reports", p. 46 | "Captures the incident category, description, Citizen-Reported Severity, geotagged location, and supporting photograph." | "Captures the incident category, description, Citizen-Reported Severity, one geotagged location, and one to three supporting photographs, the first being the primary photograph." | **Required** |
| M9 | Integrity FR "support report integrity screening": Focal p. 49, MEO p. 53, MDRRMO p. 57 | "Applies category-aware photo freshness checks and flags missing metadata, timestamp anomalies, location mismatch, and suspected duplicate images for human review." | "Applies category-aware photo freshness checks to each submitted photograph and flags missing metadata, timestamp anomalies, location mismatch, and suspected duplicate images for human review, identifying the photograph concerned." | Recommended |
| M10 | Design, ERD narrative, p. 70 | "Citizen reports are stored separately and may be associated with a common ticket if multiple submissions pertain to the same incident." | Add: "Each citizen report has one to three photograph attachment records that hold each photograph's file reference and integrity-screening metadata." | **Required** (goes with M13) |
| M11 | Tools, Cloudinary, p. 78 | "Citizen-submitted photographs will be stored separately through Cloudinary, while the database will retain the corresponding file references and report information." | "…while the database will retain the corresponding file references, the photograph metadata extracted for integrity screening, and report information. Embedded photograph metadata, including GPS coordinates, will be removed from the stored copies." | Recommended (documents the privacy safeguard) |
| M12 | Deployment, p. 79 | "…Next.js frontend will be deployed with Vercel. The NestJS backend will be deployed through Railway…" | No change. The request-size and timeout verification is an implementation task (U3). | None |
| M13 | Testing, p. 89 | "…report submission, geotagging and evidence submission, report tracking…" | "…report submission, geotagging and submission of one to three photographs, report tracking…" | Recommended |
| M14 | Appendix G, ERD (PDF p. 118) | REPORTS holds the photo fields; no attachment entity | Add the entity **REPORT_ATTACHMENTS** (`id` PK, `report_id` FK, `position`, `image_url`, `storage_public_id`, `image_phash`, `exif_captured_at`, `exif_data`, `exif_geom`, `location_mismatch_m`, `flags`, `created_at`) and the relationship REPORTS 1 — 1..3 REPORT_ATTACHMENTS ("has photographs"). Add `client_submission_id` to REPORTS. | **Required** (diagram) |
| M15 | Appendix H, REPORTS (PDF pp. 123–125) | `image_url`: "Link or path to the supporting photograph submitted with the report." `image_phash`: "Perceptual image hash used to support duplicate or related-image detection." `exif_captured_at`: "…extracted from the photograph's EXIF metadata when available." `exif_data`: "Available metadata extracted from the submitted photograph…". `location_mismatch_m`: "Distance in meters between the original citizen-submitted location and photograph EXIF location when available." `flags`: "System-generated integrity flags for human review…" | `image_url`: "Link or path to the report's primary photograph (copy of attachment position 1)." `image_phash`, `exif_captured_at`, `exif_data`, `exif_geom`: the same descriptions, applied to "the primary photograph". `location_mismatch_m`: "Largest distance in meters between the original citizen-submitted location and the EXIF location of any of the report's photographs, when available." `flags`: "…integrity flags for human review, combining every photograph's flags with report-level flags…". New row `client_submission_id`, UUID, Nullable, unique per citizen: "Random identifier generated by the citizen's browser for one submission attempt so that a retried submission does not create a duplicate report." | **Required** (data dictionary) |
| M16 | Appendix H, new REPORT_ATTACHMENTS table | none | Full dictionary as in §6.2 | **Required** (data dictionary) |
| M17 | Appendix I, Citizen A3 and A4 (PDF p. 137) | A3: "Submit a citizen report by providing category, description, severity, geotagged location, and photographic evidence." / "The report is successfully submitted with the required information and a tracking reference is generated." A4 outcome: "The submitted report, tracking reference, and report details are displayed." | A3: "…geotagged location, and one to three photographs." / "The report is successfully submitted with the required information and all attached photographs, and a tracking reference is generated." A4 outcome: "…and report details, including all attached photographs, are displayed." | Recommended (testing scenario) |
| M18 | Appendix I, MEO C2 and MDRRMO D2 (PDF pp. 139–140) | "The report details, evidence, and current ticket information are displayed." | "The report details, every attached photograph with its integrity-screening information, and current ticket information are displayed." | Recommended (testing scenario) |
| M19 | Appendix I, Focal B3 (PDF p. 138) | "The report details, location, photographic evidence, and initial routing information are displayed for review." | No wording change; see U5 (the current system does not show photos in Focal intake) | None (gap noted) |
| M20 | Appendix L, Submit Report wireframe (PDF p. 146) | Panel "1 Photographic evidence: Take a photo or browse · JPG or PNG · 1 photo required"; review row "Photo: Uploaded" | Panel "1 Photographs: up to 3 · the first is the main photo · JPG, PNG or WebP", with three tile slots; review row "Photos: 3 attached" | **Required** (wireframe) |
| M21 | Appendices D, E, F (Use Case, Context, Level 0 DFD; PDF pp. 115–117) | Report and evidence flows are named generically | No structural change; when redrawing, check that flow labels don't say "photo" in the singular | None |

---

## 14. Scope-change record (drafts; not applied)

Nothing in this section has been applied. Each stage needs the stated confirmation first. No stakeholder approval exists or is implied.

### 14.1 Stage A: record the specified idea in `docs/project-status.md` §5

Precondition: the owner approves this specification. This is a docs-only change.

> - **Multiple photo evidence per report (1–3 photos, primary first).** Specified in [`multiple-photo-evidence-spec.md`](multiple-photo-evidence-spec.md) (2026-12-12): `report_attachments` with per-photo EXIF, hash, distance and flags; report flags are the union; the 50 m and 24 h screening is unchanged; one location, report and ticket per submission; idempotent submission; EXIF stripped from stored photos. **Not queued.** Promotion into §4 needs (1) a documented requirement from MEO/MDRRMO, or an adviser-approved decision to treat it as a researcher-initiated enhancement, and (2) adviser acceptance of the required manuscript revisions (spec §13). The prerequisite privacy hardening (spec CP1: strip EXIF at upload) can be proposed separately because it fixes an existing exposure.

### 14.2 Stage B: promote to §4

Precondition: U1 and U2 are resolved, with the evidence linked. New subsection §4.6:

> ### 4.6 Multiple photo evidence — queued (promoted 20XX-XX-XX)
>
> Reason for promotion: <link to the MEO/MDRRMO statement, or to the adviser's approval as a researcher-initiated enhancement>. Manuscript revisions M6–M8, M10, M14–M16 and M20 accepted by <adviser>, <date>. Build order: spec §15 CP1 → CP8, each as its own reviewed change. Scope limits: no video, no post-submission photo editing, no permission or scoring change, no authenticated delivery, no remediation of existing assets (separate decision D13).

The §5 entry is removed in the same change (§8 maintenance rule).

### 14.3 Replacement text for `.github/ISSUE_DRAFTS/029-deferred-multiple-report-photos.md`

> # [Specified, not queued] Support multiple photos per report
>
> **Status:** Design complete in `docs/multiple-photo-evidence-spec.md` (2026-12-12). **Do not implement** until `docs/project-status.md` §4 lists it (spec §14).
>
> **Design answers:**
> - *Whose EXIF is authoritative for location?* No photo's: the citizen-confirmed pin is the only location. Each photo's GPS is compared with the pin.
> - *Flags across a set:* Each photo is screened on its own against the unchanged 50 m and 24 h rules; any photo's flag also flags the report.
> - *Duplicate check:* Each photo is compared with recent photos from other reports.
> - *Limits:* 3 photos, 8 MB each, 10 MiB total, 25 MP.
> - *Schema:* a `report_attachments` table, with the primary photo copied onto `reports`.
>
> Fraud resistance is not weakened: a stale or distant supporting photo now flags the report instead of going unchecked.
>
> **Still required before promotion:** (1) a documented MEO/MDRRMO requirement, or an adviser-approved decision to proceed as a researcher-initiated enhancement (never attributed to stakeholders without evidence); (2) adviser acceptance of the manuscript revisions in spec §13.
>
> **Related:** an existing privacy exposure (public originals keep GPS) is fixed by spec CP1 and may be proposed on its own. Video stays out of scope (030).

### 14.4 Confirmation needed

| From | What | Evidence to keep |
| --- | --- | --- |
| Owner | Approval of this specification and of D1–D14 | Review comment or approval on the docs PR |
| Capstone adviser or panel | Acceptance of the required manuscript rows (M6–M8, M10, M14–M16, M20) and a decision on the recommended ones | Written adviser note or meeting minutes |
| MEO and MDRRMO (or the designated MDRRMO/QRT Focal personnel) | A statement that one photo is sometimes insufficient for review. If they decline or cannot be reached, the adviser's alternative decision is recorded instead. | A written statement; never paraphrased into a claim the record doesn't support |

---

## 15. Implementation checkpoints and acceptance criteria

Each checkpoint is its own reviewable change with an explicit file list, and nothing is committed or pushed without owner approval. Agents run no real migration, seed or archive commands. Playwright runs are targeted, on the verified disposable copy only, with at most two multi-photo submissions per run (20 per hour limit).

| CP | Scope | Acceptance criteria | Checks |
| --- | --- | --- | --- |
| 0 | Governance (docs only): Stage A, draft 029, deployment-readiness host inconsistency | Owner approval recorded; no product code | CI docs checks |
| 1 | Privacy and bounds hardening on the **current single-photo path**: incoming transformation, pre-assigned `public_id`, 15 s timeout, `destroyImages` with the 60 s retry, cleanup of the existing orphan on transaction failure, multer `limits`, 25 MP check | Upload options asserted in `media.service.spec`; a transaction failure destroys the asset; a photo over 25 MP returns 400, not 500; an owner-run synthetic probe shows the stored original has no EXIF | `pnpm --prefix api test` (media, reports) |
| 2 | Migration 0051, Drizzle model, `database.md` | §6.5 tests pass: backfill gives exactly one position-1 row per report; repeat run is a no-op; injected failure rolls back; triggers behave as specified; `reports` rows unchanged | `test:migrations` (new group), `test:fresh-database`, `test:permissions` |
| 3 | Multi-photo submit path and idempotency (needs D12) | Edge cases 1–43 pass as unit tests; a single-photo submission gives the same report row and flags as before (parity fixtures); `deriveReportEvidence` unit tests pass | API unit tests, including a new controller-limits spec |
| 4 | Read APIs and exports | Citizen detail returns only `{position, image_url}`; staff payloads carry per-photo evidence and `max_location_mismatch_m` plus the deprecated alias; fallback for rows without attachments; public-map guard extended; export headers updated | API unit (citizen-report-view, moderation, tickets, report-exports, public-map scan) |
| 5 | Citizen UI (after the detail redesign is approved) | Edge cases 4, 6, 12–15, 22–23 and 27 behave as specified; idempotency key reused on retry; 390 px and desktop layouts verified; reduced motion respected | Root `tsc --noEmit`, ESLint, Playwright `citizen-reports.spec` (one 3-photo submission), `citizen-report-page.spec` |
| 6 | Staff UI | Per-photo flag text correct for mismatch, stale and duplicate; distance labels unambiguous; office scoping unchanged | Playwright `admin-tickets.spec`, `admin-flagged.spec` (targeted) |
| 7 | Seeds, demo, fixtures | Demo seed type-checks and passes with arrays (one 3-photo report); fresh-database harness green | `test:fresh-database`, seed type-check |
| 8 | Docs: `features.md`, `user-flows.md`, `security.md`, `testing.md`, `deployment-readiness.md` (≥ 10.5 MiB body, timeouts), `design-system.md`, `project-status.md` §3 | Updated in the same changes as the code they describe | CI |
| 9 (optional) | Read-only orphan reconciliation script | Lists unreferenced assets; deletes nothing | Unit test on the matching logic |

**Feature acceptance (all must hold):**
1. A citizen can submit 1–3 photos. Exactly one report, one ticket, one rate-limit event and one set of notifications result, with attachments in the chosen order.
2. Each photo is screened on its own with unchanged thresholds. A flag on any photo appears on the report, and staff can see which photo caused it.
3. `reports` copy columns equal position 1, and `location_mismatch_m` equals the max; the check query returns zero rows.
4. A retried or concurrent submission with the same key never creates a second report.
5. No upload failure leaves a database row; cleanup failures are logged.
6. Stored photo files contain no EXIF.
7. Citizens, the public map and other offices see nothing they couldn't see before.
8. Grouping, routing, resolution, feedback, tracking references and Operational Priority behave exactly as before.

---

## 16. Risks

| Risk | Mitigation |
| --- | --- |
| Governance: no stakeholder requirement is documented | §14 stages; no code before Stage B (CP1 is separately approvable) |
| The production edge rejects a 10.5 MiB body or times out | U3 verification before production; it already applies to today's 8 MB path |
| Cloudinary Free plan growth (1 credit ≈ 1 GB stored, 1 GB bandwidth or 1,000 transformations). Incoming transformations add one transformation per photo. | Typical stored size ≤ 1 MB per photo; monitor usage; decide plan or retention before production (U6) |
| Open unsigned transformations allow credit abuse by anyone holding a URL | Existing risk; consider strict transformations with named thumbnails as separate hardening |
| Existing assets keep GPS until D13 | Separate owner decision; new uploads are safe from CP1 onward |
| Union flags add queue noise (mostly `MISSING_METADATA` on photos shared through messaging apps) | Flags stay non-blocking; per-photo text explains the cause |
| A process crash between upload and commit orphans assets | CP9 reconciliation |
| A key lost on page reload creates a second report | That report is flagged `DUPLICATE_IMAGE` for staff; documented |
| Slow mobile uplinks (about 25 s for 3 MB at 1 Mbps) | Compression stays; progress copy; body streaming does not count toward the idle timeout |
| Dependency on the working tree: the detail-page redesign is uncommitted | CP5 waits for its approval |
| Playwright budget | At most two multi-photo submissions per targeted run |
