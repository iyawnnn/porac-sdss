import assert from "node:assert/strict";
import test from "node:test";
import { markerPosition } from "./marker-position";

// react-leaflet compares a Marker's position by reference; a new array on every render calls
// setLatLng, which collapses a spiderfied cluster before the clicked marker's preview can open.
test("the same coordinates always give the same position array", () => {
  assert.equal(markerPosition(15.07, 120.54), markerPosition(15.07, 120.54));
  assert.deepEqual(markerPosition(15.07, 120.54), [15.07, 120.54]);
});

test("different coordinates give a different position", () => {
  assert.notEqual(markerPosition(15.07, 120.54), markerPosition(15.07, 120.541));
  assert.deepEqual(markerPosition(15.07, 120.541), [15.07, 120.541]);
});
