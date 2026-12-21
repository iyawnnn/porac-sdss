import assert from "node:assert/strict";
import test from "node:test";
// Lives under lib/utils so the root test glob (docs/testing.md) runs it.
import { flagExplanations, photoFlagText } from "../../components/features/admin/flagged/flagText";

const submittedAt = "2026-12-20T12:00:00.000Z";
const photo = (position: number, flags: string[], extra: { location_mismatch_m?: number | null; exif_captured_at?: string | null } = {}) => ({
  id: position,
  position,
  image_url: `https://example.test/${position}.jpg`,
  exif_data: null,
  exif_captured_at: extra.exif_captured_at ?? null,
  location_mismatch_m: extra.location_mismatch_m ?? null,
  flags,
});

test("each photo explains its own flag", () => {
  assert.equal(photoFlagText("LOCATION_MISMATCH", photo(2, [], { location_mismatch_m: 81.4 }), submittedAt), "Photo 2: 81 m from the pin");
  assert.equal(
    photoFlagText("STALE_EVIDENCE", photo(3, [], { exif_captured_at: "2026-12-19T06:00:00.000Z" }), submittedAt),
    "Photo 3: captured 30 h before submission",
  );
  assert.equal(
    photoFlagText("TIMESTAMP_ANOMALY", photo(1, [], { exif_captured_at: "2026-12-20T17:00:00.000Z" }), submittedAt),
    "Photo 1: capture time 5 h after submission",
  );
  assert.equal(photoFlagText("DUPLICATE_IMAGE:42", photo(2, []), submittedAt), "Photo 2: looks like a photo in report #42");
  assert.equal(photoFlagText("MISSING_METADATA", photo(3, []), submittedAt), "Photo 3: no capture time in the photo");
});

test("a report flag lists only the photos that carry it, in order, and boundary stays report-level", () => {
  const report = {
    created_at: submittedAt,
    attachments: [
      photo(3, ["LOCATION_MISMATCH"], { location_mismatch_m: 120 }),
      photo(1, []),
      photo(2, ["LOCATION_MISMATCH"], { location_mismatch_m: 60 }),
    ],
  };
  assert.deepEqual(flagExplanations("LOCATION_MISMATCH", report), ["Photo 2: 60 m from the pin", "Photo 3: 120 m from the pin"]);
  assert.deepEqual(flagExplanations("BOUNDARY_FALLBACK:Poblacion:12", report), ["Pin snapped to Poblacion, 12 m outside its boundary"]);
  assert.deepEqual(flagExplanations("MISSING_METADATA", report), []);
});
