import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { KpiCard } from "./KpiCard";

test("a KPI without a comparison shows only its label and value", () => {
  const html = renderToStaticMarkup(<KpiCard delta={null} label="Overdue" value="4" />);
  assert.match(html, /Overdue/);
  assert.match(html, />4</);
  assert.doesNotMatch(html, /vs 7 days ago|—/);
});

test("a KPI with a comparison keeps the signed change and its period", () => {
  const html = renderToStaticMarkup(<KpiCard delta={{ current: 6, previous: 4, changeAbs: 2, changePct: 50 }} label="Active Tickets" value="6" />);
  assert.match(html, /\+50/);
  assert.match(html, /vs 7 days ago/);
});

test("a rising backlog reads as worse, falling as better, and volumes stay neutral", () => {
  const rising = renderToStaticMarkup(<KpiCard delta={{ current: 6, previous: 4, changeAbs: 2, changePct: 50 }} label="Active Tickets" meaning="lower-is-better" value="6" />);
  assert.match(rising, /var\(--delta-down\)/);
  const falling = renderToStaticMarkup(<KpiCard delta={{ current: 4, previous: 6, changeAbs: -2, changePct: -33.3 }} label="Active Tickets" meaning="lower-is-better" value="4" />);
  assert.match(falling, /var\(--delta-up\)/);
  const volume = renderToStaticMarkup(<KpiCard comparison="last 7 days vs previous 7" delta={{ current: 6, previous: 4, changeAbs: 2, changePct: 50 }} label="Reports This Month" value="9" />);
  assert.match(volume, /var\(--delta-flat\)/);
  assert.match(volume, /last 7 days vs previous 7/);
});
