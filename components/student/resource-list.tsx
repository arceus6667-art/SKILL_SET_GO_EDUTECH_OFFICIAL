import { ArrowUpRight, Download, FileText } from "lucide-react";
import type { ReactNode } from "react";
import type { Resource } from "@/lib/student/learning";
import { validateWorkUrl } from "@/lib/student/learning-format";

export function ResourceItem({ resource, enrollment }: { resource: Resource; enrollment: string }) {
  const external = resource.external_url && validateWorkUrl(resource.external_url, "demo");
  const href = resource.storage_path ? "/student/files?" + new URLSearchParams({ enrollment, id: resource.id }) : external;
  return <li className="learning-resource-item">
    <div className="learning-resource-info"><FileText size={17} aria-hidden="true" /><div><strong>{resource.title}</strong><span>{resource.file_type}</span>{resource.description && <p>{resource.description}</p>}</div></div>
    {href ? <a className="button button-outline button-sm" href={href} target={resource.action === "open" ? "_blank" : undefined} rel="noopener noreferrer" aria-label={(resource.action === "download" ? "Download " : "Open ") + resource.title}>
      {resource.action === "download" ? <><Download size={15} aria-hidden="true" /> Download</> : <><ArrowUpRight size={15} aria-hidden="true" /> Open</>}
    </a> : <small>Unavailable</small>}
  </li>;
}

export function ResourceList({ resources, enrollment }: { resources: Resource[]; enrollment: string }) {
  return <ul className="learning-resource-list">{resources.map((resource) => <ResourceItem key={resource.id} resource={resource} enrollment={enrollment} />)}</ul>;
}

export function ResourceAccordion({ resources, enrollment, children }: { resources: Resource[]; enrollment: string; children?: ReactNode }) {
  return <details className="learning-accordion">
    <summary>Guides, training data &amp; reference books <span>{resources.length} {resources.length === 1 ? "resource" : "resources"}</span></summary>
    <div>{resources.length ? <ResourceList resources={resources} enrollment={enrollment} /> : <p className="student-muted">No supporting materials have been published here.</p>}{children}</div>
  </details>;
}
