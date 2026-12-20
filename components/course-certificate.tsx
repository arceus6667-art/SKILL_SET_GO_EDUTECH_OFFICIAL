"use client";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useCourseAcademic } from "@/components/course-academic-status";
import { indiaTime } from "@/lib/exam-model";
import { CredentialIssueButton } from "@/components/credential-issue-button";
export function CourseCertificate() {
  const academic = useCourseAcademic();
  const record = academic?.status?.credential;
  return (
    <Card className="course-panel">
      <h2>Certificate of Completion</h2>
      <p>Power BI Applied Analytics · Issued by Skill Set Go Edutech</p>
      <p>
        28 Estimated Learning Hours · Skill Set Go Edutech program allocation.
      </p>
      {record ? (
        <>
          <div className="course-name-preview">
            <span>Confirmed official name</span>
            <strong>
              <bdi>{record.certificate_name}</bdi>
            </strong>
            <small>{record.document_number}</small>
          </div>
          <p>
            Issued {indiaTime(record.issued_at)} · Status: {record.status}
          </p>
          {record.status === "valid" ? (
            <>
              <Button asChild variant="accent">
                <Link href="/courses/power-bi-applied-analytics/certificate">
                  Download certificate PDF
                </Link>
              </Button>
              <Link
                className="course-file-link"
                href={`/verify?token=${record.verification_token}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Verify this credential ↗
              </Link>
            </>
          ) : (
            <p>
              This credential is revoked. Contact staff to resolve the
              completion requirements or a correction.
            </p>
          )}
        </>
      ) : (
        <>
          <p>
            Issuance requires your confirmed name, both approved external
            certificates, all three approved assignments and a finalized passing
            assessment. Publication of a passing grade issues one credential
            automatically.
          </p>
          <CredentialIssueButton />
        </>
      )}
    </Card>
  );
}
