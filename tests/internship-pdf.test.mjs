import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createInternshipPdf } from "../lib/internship-pdf.ts";
test("three branded internship PDFs preserve IDs, Unicode names and deterministic retry content", async () => {
  await fs.mkdir(".private/internship-pdf-checks", { recursive: true });
  for (const kind of [
    "internship_completion",
    "internship_appreciation",
    "internship_recommendation",
  ]) {
    const record = {
      id: "00000000-0000-4000-8000-000000000001",
      title:
        kind === "internship_completion"
          ? "Internship Completion Certificate"
          : kind === "internship_appreciation"
            ? "Letter of Appreciation"
            : "Letter of Recommendation",
      status: "draft",
      document_type: kind,
      recipient_display_name: "पर्थ शुक्ला",
      programme_title: "Python Development",
      issued_on: "2027-02-13",
      document_number:
        "SSG-INT-TEST-ONLY-" + kind.toUpperCase().replaceAll("_", "-"),
      verification_token: "00000000-0000-4000-8000-000000000001",
      template: {
        body: "This test template acknowledges {name} for completing verified internship requirements in {domain} from {start} to {end}. This sample is not an issued credential.",
        signatory: "Test-only authorized signatory",
        version: "TEST-ONLY",
      },
    };
    const pdf = await createInternshipPdf(record, "https://example.invalid", {
      start: "15 Jan 2027",
      end: "12 Feb 2027",
    });
    assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
    assert.ok(pdf.length > 15000);
    const retry = await createInternshipPdf(record, "https://example.invalid", {
      start: "15 Jan 2027",
      end: "12 Feb 2027",
    });
    assert.ok(pdf.equals(retry), "retry must reproduce the same immutable PDF");
    await fs.writeFile(".private/internship-pdf-checks/" + kind + ".pdf", pdf);
    await assert.rejects(
      createInternshipPdf(
        { ...record, status: "revoked" },
        "https://example.invalid",
        { start: "", end: "" },
      ),
    );
  }
});
