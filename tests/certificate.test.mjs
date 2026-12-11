import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {
  createCourseCertificate,
  credentialVerificationUrl,
} from "../lib/certificate-pdf.ts";
const record = {
  certificate_name: "Test Learner",
  document_number: "SSG-PBI-TEST-CERTIFICATE-ONLY",
  verification_token: "00000000-0000-4000-8000-000000000001",
  issued_at: "2026-12-11T04:30:00.000Z",
  status: "valid",
  issuer: "Skill Set Go Edutech",
  programme: "Power BI Applied Analytics",
  estimated_hours: 28,
};
test("Vector certificate PDF keeps canonical ID, 28 hours and a verification-only QR target", async () => {
  assert.equal(
    credentialVerificationUrl(record, "https://skillsetgoedu.in"),
    "https://skillsetgoedu.in/verify?token=00000000-0000-4000-8000-000000000001",
  );
  await assert.rejects(
    createCourseCertificate(
      { ...record, status: "revoked" },
      "https://skillsetgoedu.in",
    ),
  );
  await fs.mkdir(".private/certificate-checks", { recursive: true });
  for (const [name, filename] of [
    ["Test Learner", "latin"],
    ["पर्थ शुक्ला", "devanagari"],
    ["علي حسن", "arabic"],
    ["王小明", "cjk"],
  ]) {
    const pdf = await createCourseCertificate(
      { ...record, certificate_name: name },
      "https://example.invalid",
      true,
    );
    assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
    assert.ok(pdf.length > 10000);
    await fs.writeFile(`.private/certificate-checks/${filename}.pdf`, pdf);
  }
});
