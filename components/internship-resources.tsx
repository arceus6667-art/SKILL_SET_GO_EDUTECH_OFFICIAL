import { FileText } from "lucide-react";
import type { InternshipState } from "@/lib/internship-model";
export function InternshipResources({
  resources,
  enrollment,
}: {
  resources: InternshipState["resources"];
  enrollment: string;
}) {
  return (
    <section aria-label="Official learning resources">
      <h2>Learning resources</h2>
      <div className="internship-grid">
        {[...resources]
          .sort(
            (a, b) =>
              Number(b.document_kind === "universal_guidance") -
              Number(a.document_kind === "universal_guidance"),
          )
          .map((resource) => {
            const url =
              "/student/resource/" +
              resource.id +
              "?enrollment=" +
              encodeURIComponent(enrollment);
            return (
              <article className="card" key={resource.id}>
                <FileText aria-hidden="true" size={28} />
                <h3>{resource.title}</h3>
                {resource.document_version && (
                  <p>
                    Version {resource.document_version} · PDF
                    {resource.byte_size
                      ? " · " + Math.ceil(resource.byte_size / 1024) + " KB"
                      : ""}
                  </p>
                )}
                <p>{resource.description}</p>
                <div className="internship-actions">
                  <a
                    className="button button-outline"
                    href={
                      "/student/resource/" +
                      resource.id +
                      "/read?enrollment=" +
                      encodeURIComponent(enrollment)
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {resource.external_url ? "Open resource" : "Read Online"}
                  </a>
                  {!resource.external_url && (
                    <a className="button button-outline" href={url}>
                      Download PDF
                    </a>
                  )}
                </div>
              </article>
            );
          })}
      </div>
      {resources.length === 0 && (
        <p>No learning resources have been published yet.</p>
      )}
    </section>
  );
}
