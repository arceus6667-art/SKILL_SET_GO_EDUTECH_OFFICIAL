import { test } from "node:test";
import assert from "node:assert/strict";
import { csvRecords, adminFilter, adminView } from "../lib/admin.ts";
test("Student exports quote values and neutralize spreadsheet formulas", () => {
  const csv = csvRecords(
    [
      {
        name: 'A, "Name"',
        email: '=HYPERLINK("bad")',
        week_1: "Submitted\nReviewed",
      },
    ],
    ["name", "email", "week_1"],
  );
  assert.ok(csv.includes('"A, ""Name"""'));
  assert.ok(csv.includes('"\'=HYPERLINK(""bad"")"'));
  assert.ok(csv.includes('"Submitted\nReviewed"'));
});
test("Admin filters reject invalid identifiers and bound pagination", () => {
  assert.equal(adminView("__proto__"), "overview");
  assert.equal(
    adminFilter({ page: "-1", batch: "bad", domain: "bad" }).offset,
    0,
  );
  assert.equal(adminFilter({ page: "999999999" }).offset, 100000);
  assert.equal(adminFilter({ batch: "bad" }).batch, undefined);
});
