import http from "node:http";
import { createHash } from "node:crypto";
import { createInternshipPdf } from "../../lib/internship-pdf.ts";
import fs from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import { courseTestDb } from "../support/course-db.mjs";
const t = await courseTestDb();
const { db, identity, staff } = t;
await db.exec("reset role");
await db.exec(
  await fs.readFile("tests/support/internship-existing-schema.sql", "utf8"),
);
const catalog = JSON.parse(
  await fs.readFile("content/internship-handbooks-2027.json", "utf8"),
);
for (const source of catalog.filter((r) => r.domain))
  await db.query(
    "insert into public.internship_domains(slug,title,category,summary,duration,delivery) values($1,$1,'Test','Official source fixture','Four weeks','Virtual')",
    [source.domain],
  );
await db.exec(
  await fs.readFile(
    "supabase/migrations/20261223204312_internship_execution.sql",
    "utf8",
  ),
);
await db.exec(
  "reset role;create role service_role;grant usage on schema auth,ssg_private to service_role;alter table auth.users add column raw_app_meta_data jsonb default '{}',add column encrypted_password text;",
);
await db.exec(
  await fs.readFile(
    "supabase/migrations/20261223214950_january_release_accounts.sql",
    "utf8",
  ),
);
const student = await t.user("student");
await db.exec("reset role");
await db.query(
  "update public.profiles set display_name='QA Internship Learner',student_id='SSG-QA-001' where id=$1",
  [student],
);
const domain = (
  await db.query(
    "select id from public.internship_domains where slug='python-programming'",
  )
).rows[0].id;
const cohort = (
  await db.query("select id from public.batches where code='SSG-JAN-2027'")
).rows[0].id;
await db.exec(
  await fs.readFile(
    "supabase/migrations/20261223212439_domain_handbook_content.sql",
    "utf8",
  ),
);
const eid = (
  await db.query(
    "insert into public.enrollments(user_id,batch_id,domain_id,status) values($1,$2,$3,'active') returning id",
    [student, cohort, domain],
  )
).rows[0].id;
const call = (a, d = {}) => t.rpc("ssg_internship", { p_action: a, p_data: d });
await identity(staff, "aal2");
// Isolated clock only. Production time and real student records are never changed.
await db.exec(
  "reset role;create table ssg_private.fixture_clock(value timestamptz);insert into ssg_private.fixture_clock values(now());create or replace function ssg_private.internship_clock() returns timestamptz language sql stable set search_path='' as 'select value from ssg_private.fixture_clock';",
);
const evidenceBytes = await fs.readFile(
  "C:/Users/Parth/Downloads/Skill_Set_Go_Guidance_for_Step_by_Step_Completion_of_Internship.pdf",
);
const evidenceFiles = new Map(),
  documentFiles = new Map();
await identity(student);
const initialState = await call("state", { enrollment: eid });
for (const option of initialState.options.slice(0, 3)) {
  const ticket = await call("reserve_file", {
    enrollment: eid,
    name: "TEST-ONLY-evidence.pdf",
    mime: "application/pdf",
    size: evidenceBytes.length,
  });
  evidenceFiles.set(ticket.id, evidenceBytes);
  await db.exec("reset role");
  await db.query(
    "insert into storage.objects(bucket_id,name,metadata) values('internship-evidence',$1,$2)",
    [
      ticket.path,
      JSON.stringify({
        size: evidenceBytes.length,
        mimetype: "application/pdf",
      }),
    ],
  );
  await identity(student);
  await call("finish_file", {
    id: ticket.id,
    server_secret: "test-server-secret",
  });
  await call("credential", {
    enrollment: eid,
    id: option.id,
    file_id: ticket.id,
    learner_name: "QA Internship Learner",
    completed_on: "2026-01-01",
    notes:
      "Synthetic test record only; uploaded PDF is a fixture, not an actual issuer credential.",
  });
}
const bundle = await build({
  entryPoints: ["tests/browser/internship-entry.tsx"],
  bundle: true,
  write: false,
  platform: "browser",
  format: "iife",
  jsx: "automatic",
  tsconfig: "tsconfig.json",
  alias: {
    "next/link": path.resolve("tests/browser/link.tsx"),
    "next/navigation": path.resolve("tests/browser/session-navigation.ts"),
    "@/app/login/actions": path.resolve("tests/browser/session-actions.ts"),
  },
  define: { "process.env.NODE_ENV": '"development"' },
});
let chain = Promise.resolve();
const serial = (fn) => {
  const next = chain.then(fn);
  chain = next.catch(() => {});
  return next;
};
const server = http.createServer(
  (req, res) =>
    void serial(async () => {
      const url = new URL(req.url, "http://127.0.0.1:5325"),
        admin = (req.headers.cookie ?? "").includes("qa-intern=admin");
      const send = (status, type, body) => {
        res.writeHead(status, {
          "Content-Type": type,
          "Cache-Control": "private, no-store",
        });
        res.end(body);
      };
      try {
        if (url.pathname === "/pdf.worker.min.mjs")
          return send(
            200,
            "text/javascript",
            await fs.readFile(
              "node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
            ),
          );
        if (url.pathname === "/fixture.js")
          return send(200, "text/javascript", bundle.outputFiles[0].text);
        if (url.pathname === "/style.css")
          return send(
            200,
            "text/css",
            (
              await Promise.all(
                [
                  "app/globals.css",
                  "app/mobile.css",
                  "app/student/internship.css",
                ].map((f) => fs.readFile(f, "utf8")),
              )
            ).join("\n"),
          );
        if (["/fixture/admin", "/fixture/student"].includes(url.pathname)) {
          res.writeHead(303, {
            "Set-Cookie":
              "qa-intern=" +
              (url.pathname.endsWith("admin") ? "admin" : "student") +
              "; Path=/; SameSite=Lax",
            Location: "/",
          });
          return res.end();
        }
        await identity(admin ? staff : student, admin ? "aal2" : "aal1");
        if (
          url.pathname === "/fixture/clock-complete" &&
          req.method === "POST"
        ) {
          if (!admin)
            return send(
              403,
              "application/json",
              JSON.stringify({ error: "Admin fixture only" }),
            );
          await db.exec(
            "reset role;update ssg_private.fixture_clock set value='2027-02-13T10:00:00+05:30';",
          );
          return send(200, "application/json", JSON.stringify({ ok: true }));
        }
        if (
          url.pathname === "/api/internship/completion" &&
          req.method === "POST"
        ) {
          const application = await call("complete", { enrollment: eid });
          if (application.status !== "ok")
            return send(
              409,
              "application/json",
              JSON.stringify({
                error: application.reasons?.join(". ") ?? "Requirements remain",
              }),
            );
          const records = await call("completion_files", { enrollment: eid });
          for (const record of records.documents) {
            if (record.status === "valid") continue;
            const bytes = await createInternshipPdf(
              record,
              "http://127.0.0.1:5325",
              { start: "15/01/2027", end: "12/02/2027" },
            );
            documentFiles.set(record.id, bytes);
            await db.exec("reset role");
            await db.query(
              "insert into storage.objects(bucket_id,name,metadata) values('internship-documents',$1,$2)",
              [
                eid + "/" + record.id + ".pdf",
                JSON.stringify({
                  size: bytes.length,
                  mimetype: "application/pdf",
                }),
              ],
            );
            await identity(student);
            const published = await call("publish_document", {
              enrollment: eid,
              id: record.id,
              sha256: createHash("sha256").update(bytes).digest("hex"),
              server_secret: "test-server-secret",
            });
            if (published.status !== "ok")
              throw Error("Fixture document publication failed");
          }
          return send(200, "application/json", JSON.stringify({ ok: true }));
        }
        const docMatch = url.pathname.match(
          /^\/student\/document\/([a-f0-9-]+)$/,
        );
        if (docMatch) {
          const result = await call("document", {
            enrollment: eid,
            id: docMatch[1],
          });
          const bytes = documentFiles.get(docMatch[1]);
          if (
            result.status !== "ok" ||
            result.document.status !== "valid" ||
            !bytes
          )
            return send(403, "text/plain", "Document unavailable");
          res.writeHead(200, {
            "Content-Type": "application/pdf",
            "Content-Disposition":
              'attachment; filename="' +
              result.document.document_number +
              '.pdf"',
            "Cache-Control": "private,no-store",
          });
          return res.end(bytes);
        }
        const evidenceMatch = url.pathname.match(
          /^\/student\/file\/([a-f0-9-]+)$/,
        );
        if (evidenceMatch) {
          const result = await call("file", { id: evidenceMatch[1] });
          if (result.status !== "ok") return send(403, "text/plain", "Denied");
          return send(
            200,
            "application/pdf",
            evidenceFiles.get(evidenceMatch[1]),
          );
        }
        const resourceMatch = url.pathname.match(
          /^\/student\/resource\/([a-f0-9-]+)(\/read)?$/,
        );
        if (resourceMatch) {
          const rid = resourceMatch[1];
          const resource = (
            await db.query("select public.ssg_handbook_read($1,$2) result", [
              rid,
              admin ? null : eid,
            ])
          ).rows[0].result;
          if (!resource) return send(403, "text/plain", "Access denied");
          if (resourceMatch[2])
            return send(
              200,
              "text/html",
              '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script>window.INTERNSHIP_FIXTURE=' +
                JSON.stringify({
                  reader: {
                    title: resource.title,
                    url: "/student/resource/" + rid + "?enrollment=" + eid,
                  },
                }).replaceAll("<", "\\u003c") +
                '</script><script src="/fixture.js"></script></body></html>',
            );
          const source = catalog.find((r) =>
            resource.path.endsWith(r.sha256 + ".pdf"),
          );
          const file = source.domain
            ? path.join(
                "C:/Users/Parth/Downloads/Skill_Set_Go_All_12_Domains_Jan_2027_Updated",
                source.filename,
              )
            : path.join("C:/Users/Parth/Downloads", source.filename);
          const bytes = await fs.readFile(file);
          res.writeHead(200, {
            "Content-Type": "application/pdf",
            "Content-Disposition":
              (url.searchParams.get("mode") === "read"
                ? "inline"
                : "attachment") +
              '; filename="' +
              source.filename +
              '"',
            "Cache-Control": "private,no-store",
            "X-Frame-Options": "SAMEORIGIN",
          });
          return res.end(bytes);
        }
        if (url.pathname === "/api/internship" && req.method === "GET")
          return send(
            200,
            "application/json",
            JSON.stringify(
              await call(
                url.searchParams.get("staff") === "1" ? "staff_state" : "state",
                {
                  ...Object.fromEntries(url.searchParams),
                  enrollment:
                    url.searchParams.get("staff") === "1" ? undefined : eid,
                },
              ),
            ),
          );
        if (url.pathname === "/api/internship" && req.method === "POST") {
          let body = "";
          for await (const part of req) body += part;
          const { action, ...data } = JSON.parse(body);
          const result = await call(action, data);
          return send(
            result.status === "ok" ? 200 : 409,
            "application/json",
            JSON.stringify({
              ...result,
              ...(result.status !== "ok"
                ? {
                    error:
                      "Please check required evidence and your current submission status (" +
                      result.status +
                      ").",
                  }
                : {}),
            }),
          );
        }
        if (url.pathname !== "/") return send(404, "text/plain", "Not found");
        const state = await call(
          admin ? "staff_state" : "state",
          admin ? {} : { enrollment: eid },
        );
        return send(
          200,
          "text/html",
          '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script>window.INTERNSHIP_FIXTURE=' +
            JSON.stringify({ staff: admin, state }).replaceAll("<", "\\u003c") +
            '</script><script src="/fixture.js"></script></body></html>',
        );
      } catch (error) {
        console.error(error.message);
        return send(
          500,
          "application/json",
          JSON.stringify({ error: error.message }),
        );
      }
    }),
);
server.listen(5325, "127.0.0.1", () =>
  console.log("Isolated internship QA: http://127.0.0.1:5325"),
);
