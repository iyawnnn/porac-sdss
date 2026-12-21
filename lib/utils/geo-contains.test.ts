import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import type { FeatureCollection } from "geojson";
import { checkLocation, insideMunicipality } from "./geo-contains";

const load = (name: string) =>
  (JSON.parse(readFileSync(join(process.cwd(), "public/assets/gis", name), "utf8")) as FeatureCollection).features;
const features = [...load("porac_barangays.json"), ...load("porac_osm_boundary.json")];

test("a photo GPS inside the rectangle but outside Porac's polygons is not inside Porac", () => {
  assert.equal(insideMunicipality(features, 15.15, 120.61), false);
});

test("Poblacion is inside Porac", () => {
  assert.equal(insideMunicipality(features, 15.0711, 120.5401), true);
});

test("a match in one loaded file is confirmed while the other is still loading or failed", () => {
  const boundary = load("porac_osm_boundary.json");
  assert.equal(checkLocation([boundary, "pending"], 15.0711, 120.5401), "inside");
  assert.equal(checkLocation(["failed", boundary], 15.0711, 120.5401), "inside");
});

test("no match is pending while a file loads, unknown when one failed, outside only when all loaded", () => {
  const barangays = load("porac_barangays.json");
  const boundary = load("porac_osm_boundary.json");
  assert.equal(checkLocation([barangays, "pending"], 15.15, 120.61), "pending");
  assert.equal(checkLocation([barangays, "failed"], 15.15, 120.61), "unknown");
  assert.equal(checkLocation(["failed", "failed"], 15.0711, 120.5401), "unknown");
  assert.equal(checkLocation([barangays, boundary], 15.15, 120.61), "outside");
});
