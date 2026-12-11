import { WorkspaceBoundary } from "@/components/auth/workspace";
import Link from "next/link";
import { accountAccess } from "@/lib/auth";
import { sessionDb } from "@/lib/supabase/server";
import {
  adminViews,
  adminView,
  adminFilter,
  adminColumns,
  adminMetrics,
} from "@/lib/admin";
import { Button } from "@/components/ui/button";
import { AdminBatchForm } from "@/components/admin-batch-form";
import { AdminShell } from "@/components/admin-shell";
import { AdminCourseSummary } from "@/components/admin-course-students";
import "./admin.css";
export const dynamic = "force-dynamic";
const label = (value: string) =>
  value.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
function cell(key: string, value: unknown) {
  if (value === null || value === undefined) return "—";
  if (key === "amount_minor")
    return "₹" + (Number(value) / 100).toLocaleString("en-IN");
  if (key.endsWith("_at")) {
    const date = new Date(String(value));
    if (Number.isFinite(date.getTime()))
      return date.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  }
  return String(value);
}
export default async function Admin({
  searchParams,
}: {
  searchParams: Promise<{
    view?: string;
    q?: string;
    page?: string;
    batch?: string;
    domain?: string;
  }>;
}) {
  if ((await accountAccess()).status !== "admin")
    return <WorkspaceBoundary role="admin" />;
  const query = await searchParams,
    view = adminView(query.view),
    filter = adminFilter(query);
  const db = await sessionDb();
  const [{ data, error }, identity] = await Promise.all([
    db!.rpc("ssg_admin_read", { p_section: view, p_filter: filter }),
    db!.auth.getUser(),
  ]);
  const available = !error && data?.status === "ok",
    rows: Record<string, unknown>[] =
      available && Array.isArray(data.rows) ? data.rows : [];
  const metrics: Record<string, number> = available ? data.metrics || {} : {},
    total = available ? Number(data.total) || 0 : 0,
    page = filter.offset / 10 + 1;
  const parameters = {
    view,
    q: filter.q,
    ...(filter.batch ? { batch: filter.batch } : {}),
    ...(filter.domain ? { domain: filter.domain } : {}),
  };
  const href = (next: number) =>
    "/admin?" + new URLSearchParams({ ...parameters, page: String(next) });
  const exportHref = "/admin/export?" + new URLSearchParams(parameters);
  return (
    <AdminShell
      view={view}
      email={identity.data.user?.email || "Administrator"}
    >
      <div className="academy-admin-title">
        <div>
          <p className="eyebrow">ACADEMY OPERATIONS</p>
          <h1>{adminViews[view]}</h1>
        </div>
        <Link className="button button-outline" href={href(page)}>
          Refresh
        </Link>
      </div>
      {view === "overview" && <AdminCourseSummary />}
      {!available ? (
        <div role="alert" className="card admin-empty">
          <h2>Admin data could not be loaded</h2>
          <p>
            Your sign-in is preserved. Retry, or confirm that your account has
            permission to view this section and a current authenticator
            verification.
          </p>
          <Link href={href(page)}>Retry this section</Link>
        </div>
      ) : (
        <>
          <form className="academy-admin-filters" action="/admin">
            <input type="hidden" name="view" value={view} />
            <label>
              Batch
              <select name="batch" defaultValue={filter.batch || ""}>
                <option value="">All batches</option>
                {(data.batches || []).map(
                  (batch: { id: string; label: string }) => (
                    <option value={batch.id} key={batch.id}>
                      {batch.label}
                    </option>
                  ),
                )}
              </select>
            </label>
            <label>
              Domain
              <select name="domain" defaultValue={filter.domain || ""}>
                <option value="">All domains</option>
                {(data.domains || []).map(
                  (domain: { id: string; label: string }) => (
                    <option value={domain.id} key={domain.id}>
                      {domain.label}
                    </option>
                  ),
                )}
              </select>
            </label>
            {view !== "overview" ? (
              <label>
                Search
                <input
                  name="q"
                  defaultValue={filter.q}
                  maxLength={120}
                  placeholder="Name, email, reference…"
                />
              </label>
            ) : null}
            <Button variant="outline">Apply filters</Button>
            <a className="academy-export" href={exportHref}>
              Export students / weekly status CSV
            </a>
            <Link className="academy-clear" href={"/admin?view=" + view}>
              Reset
            </Link>
          </form>
          {view === "overview" ? (
            <>
              <div className="academy-metric-grid">
                {adminMetrics.map(([id, title]) => (
                  <article key={id}>
                    <span>{title}</span>
                    <strong>
                      {id === "verifiedTotal"
                        ? "₹" +
                          ((Number(metrics[id]) || 0) / 100).toLocaleString(
                            "en-IN",
                          )
                        : (Number(metrics[id]) || 0).toLocaleString("en-IN")}
                    </strong>
                  </article>
                ))}
              </div>
              <section className="academy-admin-panel">
                <h2>Weekly submission overview</h2>
                <p>
                  Student counts reflect unique weekly submissions. Submitted
                  work still requires staff assessment.
                </p>
                <div className="admin-table">
                  <table>
                    <thead>
                      <tr>
                        <th>Week</th>
                        <th>Submitted students</th>
                        <th>Reviewed students</th>
                        <th>Not submitted</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.weekly || []).map(
                        (week: {
                          week: number;
                          submitted: number;
                          assessed: number;
                        }) => (
                          <tr key={week.week}>
                            <td>Week {week.week}</td>
                            <td>{week.submitted}</td>
                            <td>{week.assessed}</td>
                            <td>
                              {Math.max(
                                0,
                                Number(metrics.enrolledStudents || 0) -
                                  week.submitted,
                              )}
                            </td>
                          </tr>
                        ),
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="academy-admin-panel">
                <h2>Enrollment by batch and domain</h2>
                {data.register?.length ? (
                  <div className="admin-table">
                    <table>
                      <thead>
                        <tr>
                          <th>Batch</th>
                          <th>Domain</th>
                          <th>Enrolled students</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.register.map(
                          (row: {
                            batch: string;
                            domain: string;
                            enrolled: number;
                          }) => (
                            <tr key={row.batch + row.domain}>
                              <td>{row.batch}</td>
                              <td>{row.domain}</td>
                              <td>{row.enrolled}</td>
                            </tr>
                          ),
                        )}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p>No enrollment records match these filters.</p>
                )}
              </section>
            </>
          ) : (
            <>
              <p className="academy-record-count">
                {total} matching records · Page {page} · Dates shown in IST
              </p>
              {rows.length ? (
                <div className="admin-table">
                  <table>
                    <thead>
                      <tr>
                        {adminColumns[view].map((key) => (
                          <th key={key}>{label(key)}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, index) => (
                        <tr key={String(row.id || index)}>
                          {adminColumns[view].map((key) => (
                            <td key={key}>{cell(key, row[key])}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="card admin-empty">
                  <h2>No matching records</h2>
                  <p>
                    Try clearing the search or choosing another batch or domain.
                  </p>
                </div>
              )}
              {view === "batches"
                ? rows.map((row) => (
                    <AdminBatchForm key={String(row.id)} batch={row} />
                  ))
                : null}
              <nav className="admin-pagination" aria-label="Record pages">
                {page > 1 ? (
                  <Link href={href(page - 1)}>Previous page</Link>
                ) : null}
                {filter.offset + 10 < total ? (
                  <Link href={href(page + 1)}>Next page</Link>
                ) : null}
              </nav>
            </>
          )}
        </>
      )}
    </AdminShell>
  );
}
