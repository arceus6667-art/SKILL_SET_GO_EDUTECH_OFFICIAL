import http from "node:http";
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
await db.exec(
  await fs.readFile(
    "supabase/migrations/20261223204312_internship_execution.sql",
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
    "insert into public.internship_domains(slug,title,category,summary,duration,delivery) values('qa-python','Python Development','Test','Isolated QA domain','Four weeks','Virtual') returning id",
  )
).rows[0].id;
const cohort = (
  await db.query(
    "insert into public.batches(code,starts_at,ends_at,opens_at,closes_at) values('QA-INTERNSHIP',now()-interval '7 days',now()+interval '21 days',now()-interval '20 days',now()-interval '10 days') returning id",
  )
).rows[0].id;
const eid = (
  await db.query(
    "insert into public.enrollments(user_id,batch_id,domain_id,status) values($1,$2,$3,'active') returning id",
    [student, cohort, domain],
  )
).rows[0].id;
const call = (a, d = {}) => t.rpc("ssg_internship", { p_action: a, p_data: d });
await identity(staff, "aal2");
for (let week = 1; week <= 4; week++)
  await call("config_week", {
    batch: cohort,
    domain,
    week,
    title: [
      "Scope and foundations",
      "Implementation",
      "Testing and refinement",
      "Final project",
    ][week - 1],
    due: new Date(Date.now() + week * 86400000).toISOString(),
    published: true,
    late_allowed: false,
    tasks: [
      {
        id: "task-" + week,
        title: "Python practical " + week,
        instructions:
          "Build the approved classroom example. Explain the approach, include output and describe how you validated the result.",
        required: true,
        required_fields: ["explanation", "methodology", "results"],
      },
    ],
  });
await call("config_option", {
  domain,
  title: "QA Python credential",
  issuer: "Test-only external issuer",
  url: "https://example.invalid/course",
  description: "Fictional credential option for isolated browser review.",
  active: true,
});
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
        if (url.pathname.startsWith("/fixture/")) {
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
          '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script>window.INTERNSHIP_FIXTURE=' +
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
