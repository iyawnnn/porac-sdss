import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { KpiCard } from "./KpiCard";

test("a KPI without a comparison shows only its label and value", () => {
  const html = renderToStaticMarkup(<KpiCard delta={null} label="Overdue" value="4" />);
  assert.match(html, /Overdue/);
  assert.match(html, />4</);
  assert.doesNotMatch(html, /vs last week|—/);
});

test("a KPI with a comparison keeps the signed change and its period", () => {
  const html = renderToStaticMarkup(<KpiCard delta={{ current: 6, previous: 4, changeAbs: 2, changePct: 50 }} label="Active Tickets" value="6" />);
  assert.match(html, /\+50/);
  assert.match(html, /vs last week/);
});
