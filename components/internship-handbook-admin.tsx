"use client";
import { useState } from "react";
import {
  InternshipField,
  InternshipForm,
  InternshipUpload,
} from "@/components/internship-portal";
export type HandbookVersion = {
  id: string;
  domain_id: string | null;
  title: string;
  document_key: string;
  document_version: string;
  sha256: string;
  byte_size: number;
  archived_at: string | null;
};
export function InternshipHandbookAdmin({
  domains,
  versions,
  onSaved,
}: {
  domains: { id: string; title: string; slug: string }[];
  versions: HandbookVersion[];
  onSaved: () => void;
}) {
  const [path, setPath] = useState(""),
    [selected, setSelected] = useState("");
  const current = versions.find((v) => v.id === selected);
  return (
    <section>
      <h2>Official PDF resources</h2>
      <p>
        Publish a new version to replace a handbook. Previous versions remain
        available to staff.
      </p>
      <label>
        Replace an existing resource
        <select value={selected} onChange={(e) => setSelected(e.target.value)}>
          <option value="">Add a resource</option>
          {versions
            .filter((v) => !v.archived_at)
            .map((v) => (
              <option key={v.id} value={v.id}>
                {v.title}
              </option>
            ))}
        </select>
      </label>
      <InternshipUpload
        enrollment="staff"
        mode="resource"
        onUploaded={setPath}
      />
      <InternshipForm
        key={selected}
        action="handbook_manage"
        data={{ path }}
        onSaved={onSaved}
        label="Publish PDF version"
      >
        <InternshipField
          name="document_key"
          label="Stable document key (universal-guidance or handbook:domain-slug)"
          value={current?.document_key}
          required
        />
        <label>
          Assigned domain
          <select name="domain" defaultValue={current?.domain_id ?? ""}>
            <option value="">Common resource for all enrolled students</option>
            {domains.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
        </label>
        <InternshipField
          name="title"
          label="Official document title"
          value={current?.title}
          required
        />
        <InternshipField
          name="version"
          label="New version identifier"
          required
        />
        <InternshipField
          name="description"
          label="Description and policy clarification"
          type="textarea"
        />
        <p>
          {path
            ? "PDF uploaded. Complete the details to publish it."
            : "Upload a PDF before publishing."}
        </p>
      </InternshipForm>
      <h3>Version history</h3>
      {versions.map((v) => (
        <article className="card" key={v.id}>
          <h3>{v.title}</h3>
          <p>
            {v.document_version} · {v.archived_at ? "Archived" : "Active"} ·{" "}
            {Math.ceil(v.byte_size / 1024)} KB
          </p>
          <p style={{ overflowWrap: "anywhere" }}>SHA-256 {v.sha256}</p>
          <a
            href={"/student/resource/" + v.id + "/read"}
            target="_blank"
            rel="noopener noreferrer"
          >
            Read PDF
          </a>
          {" · "}
          <a href={"/student/resource/" + v.id}>Download PDF</a>
        </article>
      ))}
    </section>
  );
}
