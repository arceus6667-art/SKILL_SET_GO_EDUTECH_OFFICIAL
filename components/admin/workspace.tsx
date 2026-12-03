import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Activity, Bell, BookOpen, CalendarDays, ClipboardCheck, ClipboardList, CreditCard, FileBadge, Inbox, LayoutGrid, LifeBuoy, Mail, Menu, Settings, Users, UserRound, Globe, MessagesSquare } from "lucide-react";
import { signOut } from "@/app/login/actions";
import { ThemeSwitch } from "@/components/site-nav";
import { RefreshWorkspace } from "@/components/student/controls";
import { Button } from "@/components/ui/button";
import { adminRead, filters, getAdminAccess, param, uuid, type AdminData, type Choice, type Query, type Row } from "@/lib/admin/data";
import { adminHref, canRead, currency, labelFor, modules, paymentColumns, weeklyColumns, type Section } from "@/lib/admin/modules";
import { DeliveryWorkspace } from "./delivery-workspace";
import { AcademicWorkspace } from "./academic-workspace";
import { academicSections, academicRead } from "@/lib/admin/academic";
import { ManageForm } from "./manage-form";

const icons = [LayoutGrid, Users, ClipboardCheck, CalendarDays, Activity, UserRound, ClipboardList, ClipboardCheck, BookOpen, Inbox, FileBadge,
  CreditCard, MessagesSquare, Bell, LifeBuoy, Mail, Globe, Settings];
const metrics = [
  ["registeredStudents","Registered students"], ["existingCandidates","Existing candidates"], ["paidCandidates","Paid enrollment candidates"],
  ["activeCandidates","Active candidates"], ["approvedCompletions","Approved completions"], ["assessedSubmissions","Assessed submissions"],
  ["offerLetters","Published offer letters"], ["enrolledStudents","Enrolled students"], ["withSubmissions","Students with submissions"],
  ["fourWeeks","All four weeks submitted"], ["awaitingReview","Projects awaiting review"], ["paymentsAwaiting","Payments awaiting verification"],
  ["verifiedTotal","Verified payment total"], ["completionDocuments","Published completion documents"],
];
const enrollmentMetrics = [
  ["registrations","Total registrations"], ["paymentPending","Payment pending"], ["paidCandidates","Payment received"],
  ["awaitingApproval","Awaiting admin approval"], ["approvedEnrollments","Approved enrollments"], ["provisioning","Account provisioning pending"],
  ["offerSent","Offer letter sent"], ["failedJobs","Failed onboarding jobs"],
];
const defaultColumns: Partial<Record<Section, string[]>> = {
  applications: ["name","email","domain","batch","status","reference"],
  enrollment: ["name","email","domain","batch","status","source"],
  candidates: ["name","student_id","email","phone","domain","batch","status"],
  batches: ["code","opens_at","closes_at","starts_at","capacity","registration_mode","published"],
  payments: paymentColumns, "students-records": weeklyColumns, "weekly-tracking": weeklyColumns,
};

function value(row: Row, key: string) {
  const cell = row[key];
  if (cell === null || cell === undefined || cell === "") return "—";
  if (key === "amount_minor") return currency(Number(cell), String(row.currency ?? "INR"));
  if (typeof cell === "boolean") return cell ? "Yes" : "No";
  if (typeof cell === "number" || typeof cell === "string") {
    if (key.endsWith("_at") && typeof cell === "string" && Number.isFinite(Date.parse(cell))) {
      return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(cell));
    }
    if (["status", "provider_status", "review_status", "registration_mode", "source"].includes(key)) return labelFor(String(cell));
    return String(cell);
  }
  return "—";
}

function Table({ title, rows, columns, section }: { title?: string; rows: Row[]; columns: string[]; section?: Section }) {
  const detail = section && ["students-records","candidates","applications","payments","batches","enrollment"].includes(section);
  return <section className="admin-card">
    {title && <h2>{title}</h2>}
    {rows.length ? <div className="admin-table-wrap" tabIndex={0} role="region" aria-label={title ?? "Management records"}>
      <table><thead><tr>{columns.map((column) => <th scope="col" key={column}>{labelFor(column)}</th>)}{detail && <th scope="col">Record</th>}</tr></thead>
      <tbody>{rows.map((row, index) => {
        const href = section && typeof row.id === "string" ? adminHref(section === "enrollment" ? "applications" : section) + "/" + row.id : "";
        return <tr key={String(row.id ?? index)}>{columns.map((column) => <td key={column}>
          {detail && href && (column === "name" || column === "code") ? <Link href={href}>{value(row,column)}</Link> : value(row,column)}
        </td>)}{detail && <td><Link href={href}>Open</Link></td>}</tr>;
      })}</tbody></table>
    </div> : <p className="admin-empty">No records match this view.</p>}
  </section>;
}

function Metrics({ values, definitions }: { values: Record<string, number>; definitions: string[][] }) {
  return <dl className="admin-metrics">{definitions.map(([key,label]) => <div key={key} className="admin-card">
    <dt>{label}</dt><dd>{key === "verifiedTotal" ? currency(values[key] ?? 0) : (values[key] ?? 0).toLocaleString("en-IN")}</dd>
  </div>)}</dl>;
}

function SelectChoices({ name, label, options, current, required = false }: {
  name: string; label: string; options: Choice[]; current?: string; required?: boolean;
}) {
  return <label>{label}<select name={name} defaultValue={current ?? ""} required={required}>
    <option value="">{required ? "Select " + label.toLowerCase() : "All " + label.toLowerCase() + "s"}</option>
    {options.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
  </select></label>;
}

function queryString(query: Query, extra: Record<string, string> = {}) {
  const parameters = new URLSearchParams();
  for (const key of ["batch","domain","q","status"]) {
    const chosen = param(query[key]);
    if (chosen) parameters.set(key, chosen);
  }
  for (const [key, chosen] of Object.entries(extra)) parameters.set(key, chosen);
  return "?" + parameters.toString();
}

function Toolbar({ section, query, data }: { section: Section; query: Query; data: AdminData }) {
  const status = ["students-records","weekly-tracking"].includes(section);
  return <form method="get" action={adminHref(section)} className="admin-toolbar admin-card">
    <SelectChoices name="batch" label="Batch" options={data.batches} current={param(query.batch)} />
    <SelectChoices name="domain" label="Domain" options={data.domains} current={param(query.domain)} />
    {section !== "overview" && <label>Search<input name="q" defaultValue={param(query.q)} maxLength={120} placeholder={section === "payments" ? "Name, email, ID or order" : "Search records"} /></label>}
    {status && <label>Submission status<select name="status" defaultValue={param(query.status)}>
      <option value="">All statuses</option>{["Not Submitted","Submitted","Reviewed","Revision Required","Approved"].map((item) => <option key={item}>{item}</option>)}
    </select></label>}
    <div className="admin-buttons">
      <Button size="sm" type="submit">Apply filters</Button>
      {["overview","students-records","weekly-tracking"].includes(section) && <Button size="sm" variant="outline" asChild>
        <a href={"/admin/export" + queryString(query, { kind: "students" })}>Export Students / Weekly Status CSV</a>
      </Button>}
      {section === "payments" && <Button size="sm" variant="outline" asChild><a href={"/admin/export" + queryString(query, { kind: "payments" })}>Export Payments CSV</a></Button>}
    </div>
  </form>;
}

function Fields({ row, keys }: { row: Row; keys: string[] }) {
  return <dl className="admin-fields">{keys.map((key) => <div key={key}><dt>{labelFor(key)}</dt><dd>{value(row,key)}</dd></div>)}</dl>;
}

const rowList = (input: unknown): Row[] => Array.isArray(input) ? input : [];
const isoIst = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value)) ?
  new Date(Date.parse(value) + 330*60*1000).toISOString().slice(0,16) : "";

function RecordDetail({ row, section, data, writable }: { row: Row; section: Section; data: AdminData; writable: boolean }) {
  const id = String(row.id);
  const applications = section === "applications";
  const payments = section === "payments";
  const candidates = section === "candidates";
  const batches = section === "batches";
  return <div className="admin-stack">
    <Link className="admin-back" href={adminHref(section)}>Back to {modules.find(([slug]) => slug === section)?.[1]}</Link>
    <section className="admin-card">
      <h2>{String(row.name ?? row.code ?? "Record details")}</h2>
      <Fields row={row} keys={applications ? ["reference","status","source","name","email","phone","linkedin","domain","batch","internship_start","motivation"]
        : candidates ? ["student_id","email","phone","city","linkedin","github","batch","domain","start_date","status"]
        : batches ? defaultColumns.batches! : payments ? paymentColumns : weeklyColumns} />
    </section>
    {applications && <>
      <Table title="Payment records" rows={rowList(row.payments)} columns={["order_reference","provider_reference","amount_minor","provider_status","review_status"]} section="payments" />
      <Table title="Accepted policies" rows={rowList(row.policies)} columns={["kind","version","accepted_at"]} />
      {writable && !["approved","withdrawn"].includes(String(row.status)) && <section className="admin-card admin-buttons">
        {row.status !== "declined" && <ManageForm operation="approve" id={id} label="Approve enrollment"><label>Internship start date<input type="date" name="start" defaultValue={String(row.internship_start ?? "")} /></label></ManageForm>}
        {row.status !== "declined" && <ManageForm operation="reject" id={id} label="Reject application" variant="outline" />}
      </section>}
    </>}
    {payments && writable && <section className="admin-card">
      <h2>Administrative review</h2>
      <ManageForm operation="review-payment" id={id} label="Save Review Status">
        <label>Review status<select name="decision" defaultValue={String(row.review_status)}><option value="pending">Pending</option>
          <option value="verified" disabled={row.provider_status !== "paid"}>Verified</option><option value="rejected">Rejected</option></select></label>
        <label>Review notes<textarea name="notes" maxLength={2000} rows={3} defaultValue={String(row.review_notes ?? "")} /></label>
      </ManageForm>
    </section>}
    {candidates && writable && <>
      <section className="admin-card"><h2>Candidate profile</h2>
        <ManageForm operation="save-profile" id={id} label="Save Profile">
          <div className="admin-fields">{["name","phone","city","linkedin","github"].map((key) => <label key={key}>{labelFor(key)}
            <input name={key} defaultValue={String(row[key] ?? "")} required={key === "name"} maxLength={key === "name" ? 140 : 300} /></label>)}</div>
        </ManageForm>
      </section>
      {typeof row.enrollment_id === "string" && <section className="admin-card"><h2>Programme assignment</h2>
        <ManageForm operation="assign-domain" id={id} label="Assign / Change Domain">
          <input type="hidden" name="enrollment" value={row.enrollment_id} />
          <SelectChoices name="batch" label="Batch" options={data.batches} current={data.batches.find((item) => item.label === row.batch)?.id} required />
          <SelectChoices name="domain" label="Domain" options={data.domains} current={data.domains.find((item) => item.label === row.domain)?.id} required />
          <label>Internship start date<input type="date" name="start" defaultValue={String(row.start_date ?? "")} /></label>
        </ManageForm></section>}
      <section className="admin-card admin-buttons">
        {row.status === "active" && <ManageForm operation="suspend" id={id} label="Suspend" variant="outline" />}
        {row.status === "suspended" && <ManageForm operation="reactivate" id={id} label="Reactivate" />}
        <ManageForm operation="invite" id={id} label="Send Account Invitation" variant="outline" />
      </section>
    </>}
    {batches && writable && <section className="admin-card"><h2>Batch configuration</h2>
      <ManageForm operation="configure-batch" id={id} label="Save Batch">
        <div className="admin-fields">{["opens","closes","starts"].map((key) => <label key={key}>{labelFor(key)} (IST)
          <input required type="datetime-local" name={key} defaultValue={isoIst(row[key+"_at"])} /></label>)}
          <label>Capacity<input required type="number" name="capacity" min={1} defaultValue={String(row.capacity ?? "")} /></label>
        </div>
        <label className="admin-check"><input type="checkbox" name="published" value="yes" defaultChecked={row.published === true} /> Published</label>
        <label className="admin-check"><input type="checkbox" name="open" value="yes" defaultChecked={row.registration_mode === "internal"} /> Enable internal registration</label>
      </ManageForm>
    </section>}
  </div>;
}

function EnrollmentForms({ data }: { data: AdminData }) {
  return <div className="admin-split">
    <section className="admin-card"><h2>Manual registration</h2>
      <ManageForm operation="import" label="Add Registration">
        <SelectChoices name="batch" label="Batch" options={data.batches} required />
        <SelectChoices name="domain" label="Domain" options={data.domains} required />
        <label>Full name<input name="name" required minLength={2} maxLength={140} /></label>
        <label>Email address<input name="email" required type="email" maxLength={254} /></label>
        <label>LinkedIn profile<input name="linkedin" type="url" maxLength={300} /></label>
      </ManageForm>
    </section>
    <section className="admin-card"><h2>Bulk registration</h2>
      <p>Use up to 100 rows with name, email and domain_id columns.</p>
      <ManageForm operation="import" label="Import CSV">
        <SelectChoices name="batch" label="Batch" options={data.batches} required />
        <label>Candidate CSV<input name="csv" type="file" accept=".csv,text/csv" required /></label>
      </ManageForm>
      <details><summary>Domain IDs</summary><ul>{data.domains.map(({ id,label }) => <li key={id}>{label} <code>{id}</code></li>)}</ul></details>
    </section>
  </div>;
}

export async function AdminPage({ section, query, id }: { section: Section; query: Query; id?: string }) {
  const access = await getAdminAccess();
  if (access.status === "signed-out") redirect("/staff/login");
  if (access.status === "mfa") redirect("/staff/mfa");
  if (access.status === "suspended") redirect("/auth/status?state=suspended");
  if (access.status === "unavailable") return <div className="admin-access"><h1>Administration is temporarily unavailable</h1><RefreshWorkspace /></div>;
  if (access.status !== "admin") redirect("/auth/status?state=staff");
  const links = modules.filter(([slug]) => canRead(access.staffRole, slug));
  if (section === "overview" && !canRead(access.staffRole, section)) redirect(adminHref(links[0][0]));
  if (!canRead(access.staffRole, section)) notFound();
  if (id && (!uuid(id) || !["students-records","candidates","applications","payments","batches","tasks","resources","website-management","weekly-tracking","support"].includes(section))) notFound();
  const page = Math.min(10000, Math.max(1, Math.trunc(Number(param(query.page))) || 1));
  const academic = academicSections.includes(section);
  const delivery = section === "documents" ? "/admin/documents" : section === "email-automation" ? "/admin/email-automation" : null;
  const [data, support] = await Promise.all([academic || delivery ? null : adminRead(section, filters(id ? {} : query, id, id ? 0 : (page - 1) * 10)), canRead(access.staffRole, "support") ? academicRead("support", {}, undefined, 0, 1) : null]);
  const title = modules.find(([slug]) => slug === section)![1];
  const writable = ["super_admin","administrator"].includes(access.staffRole);
  if (id && data?.rows.length === 0) notFound();
  const nav = <nav aria-label="Administration modules">{links.map(([slug,label]) => {
    const Icon = icons[modules.findIndex(([key]) => key === slug)];
    return <Link key={slug} href={adminHref(slug)} aria-current={section === slug ? "page" : undefined}><Icon size={16} aria-hidden="true" />{label}{slug === "support" && Boolean(support?.pending) && <small className="admin-support-count" aria-label={support?.pending+" unread conversations"}>{support?.pending}</small>}</Link>;
  })}</nav>;
  return <div className="admin-shell">
    <aside className="admin-sidebar"><Link href="/admin" className="admin-brand"><Image src="/logo.webp" alt="" height={45} width={45} />
      <span>Skill Set Go <small>Edutech</small></span></Link>{nav}</aside>
    <div className="admin-main">
      <header className="admin-header">
        <details className="admin-mobile-menu"><summary aria-label="Administration modules"><Menu size={20} /></summary>{nav}</details>
        <strong>Academy Administration</strong>
        <div className="admin-account"><ThemeSwitch /><span title={access.email}>{access.email}</span>
          <form action={signOut}><Button size="sm" variant="outline">Sign Out</Button></form>
        </div>
      </header>
      <div className="admin-content">
        <div className="admin-heading"><div><p className="eyebrow">Skill Set Go Edutech</p><h1>{title}</h1></div><RefreshWorkspace /></div>
        {delivery ? <DeliveryWorkspace path={delivery} query={query} /> : academic ? <>{section === "website-management" && !id && writable && <DeliveryWorkspace path="/admin/website-management" query={query} />}<AcademicWorkspace section={section} query={query} id={id} role={access.staffRole} /></> : !data ? <p className="admin-card" role="alert">Records could not be loaded. Refresh to try again.</p> : id ?
          <RecordDetail row={data.rows[0]} section={section} data={data} writable={writable} /> : <>
          <Toolbar section={section} query={query} data={data} />
          {section === "overview" ? <>
            <Metrics values={data.metrics} definitions={metrics} />
            <div className="admin-split"><Table title="Weekly submission overview" rows={data.weekly} columns={["week","submitted","assessed"]} />
              <Table title="Batch-wise enrollment register" rows={data.register} columns={["batch","domain","enrolled"]} /></div>
            <Table title="Payment register" rows={data.payments} columns={["name","batch","domain","amount_minor","provider_status","review_status"]} />
            <Button size="sm" variant="outline" asChild><a href={"/admin/export" + queryString(query,{kind:"payments"})}>Export Payments CSV</a></Button>
          </> : <>
            {section === "enrollment" && <><Metrics values={data.metrics} definitions={enrollmentMetrics} />{writable && <EnrollmentForms data={data} />}</>}
            {section === "payments" && <Metrics values={data.metrics} definitions={[["verifiedTotal","Verified payment total"],["paymentsAwaiting","Payments awaiting verification"]]} />}
            <Table section={section} rows={data.rows} columns={defaultColumns[section] ?? Object.keys(data.rows[0] ?? {}).filter((key) => key !== "id")} />
            {data.total > 10 && <div className="admin-buttons admin-pagination"><span>Page {page} of {Math.ceil(data.total / 10)}</span>
              {page > 1 && <Button size="sm" variant="outline" asChild><Link href={queryString(query,{page:String(page-1)})}>Previous</Link></Button>}
              {page*10 < data.total && <Button size="sm" variant="outline" asChild><Link href={queryString(query,{page:String(page+1)})}>Next</Link></Button>}
            </div>}
          </>}
        </>}
      </div>
    </div>
  </div>;
}
