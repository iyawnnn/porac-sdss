import assert from "node:assert/strict";
import test from "node:test";
// Lives under lib/utils so the root test glob (docs/testing.md) runs it.
import { flagExplanations, photoFlagDetail } from "../../components/features/admin/flagged/flagText";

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
  assert.equal(photoFlagDetail("LOCATION_MISMATCH", photo(2, [], { location_mismatch_m: 81.4 }), submittedAt), "81 m from the pin");
  assert.equal(
    photoFlagDetail("STALE_EVIDENCE", photo(3, [], { exif_captured_at: "2026-12-19T06:00:00.000Z" }), submittedAt),
    "captured 30 h before submission",
  );
  assert.equal(
    photoFlagDetail("TIMESTAMP_ANOMALY", photo(1, [], { exif_captured_at: "2026-12-20T17:00:00.000Z" }), submittedAt),
    "capture time 5 h after submission",
  );
  assert.equal(photoFlagDetail("DUPLICATE_IMAGE:42", photo(2, []), submittedAt), "looks like a photo in report #42");
  assert.equal(photoFlagDetail("MISSING_METADATA", photo(3, []), submittedAt), "no capture time in the photo");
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
  assert.deepEqual(flagExplanations("LOCATION_MISMATCH", report), [
    { source: "Photo 2", detail: "60 m from the pin" },
    { source: "Photo 3", detail: "120 m from the pin" },
  ]);
  assert.deepEqual(flagExplanations("BOUNDARY_FALLBACK:Poblacion:12", report), [{ source: "Pin", detail: "Snapped to Poblacion, 12 m outside its boundary" }]);
  assert.deepEqual(flagExplanations("MISSING_METADATA", report), []);
});
