// Isolated local UI test: real product component + actual migrations, fixture auth/storage.
// Never imported by the Next application. Binds loopback only; does not change Supabase.
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import { courseTestDb } from "../support/course-db.mjs";
import { validFileHeader } from "../../lib/course-files.ts";
const t = await courseTestDb(),
  learner = await t.learner("Local Test Learner");
await t.approveAll(learner);
await t.identity(t.staff, "aal2");
await t.staffAction("schedule", {
  title: "Local QA — available after coursework approval",
  opens_at: new Date(Date.now() - 60000).toISOString(),
  last_start_at: "infinity",
  published: true,
});
const script = await build({
  entryPoints: ["tests/browser/exam-entry.tsx"],
  bundle: true,
  write: false,
  platform: "browser",
  format: "iife",
  jsx: "automatic",
  tsconfig: "tsconfig.json",
  alias: { "next/link": path.resolve("tests/browser/link.tsx") },
  define: { "process.env.NODE_ENV": '"development"' },
});
const cssFiles = (await fs.readdir(".next/static/chunks")).filter((p) =>
    p.endsWith(".css"),
  ),
  css = (
    await Promise.all(
      cssFiles.map((p) => fs.readFile(".next/static/chunks/" + p, "utf8")),
    )
  ).join("\n");
let chain = Promise.resolve();
function serial(fn) {
  const next = chain.then(fn);
  chain = next.catch(() => {});
  return next;
}
const tickets = new Map();
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1:5317"),
    send = (status, type, body) => {
      res.writeHead(status, {
        "Content-Type": type,
        "Cache-Control": "no-store",
      });
      res.end(body);
    };
  try {
    if (url.pathname === "/fixture.js")
      return send(200, "text/javascript", script.outputFiles[0].text);
    if (url.pathname === "/style.css") return send(200, "text/css", css);
    if (url.pathname.startsWith("/_next/static/")) {
      const target = path.resolve(
        ".next/static",
        url.pathname.slice("/_next/static/".length),
      );
      if (!target.startsWith(path.resolve(".next/static") + path.sep))
        return send(404, "text/plain", "Not found");
      return send(
        200,
        url.pathname.endsWith(".woff2")
          ? "font/woff2"
          : "application/octet-stream",
        await fs.readFile(target),
      );
    }
    if (url.pathname === "/courses/dataset")
      return send(
        200,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        await fs.readFile(
          "../../outputs/powerbi-classroom/Employee_Management_Classroom.xlsx",
        ),
      );
    if (url.pathname === "/api/courses/exam" && req.method === "POST") {
      const chunks = [];
      for await (const chunk of req) {
        chunks.push(chunk);
        if (chunks.reduce((n, b) => n + b.length, 0) > 100000)
          throw Error("Request too large");
      }
      const body = JSON.parse(Buffer.concat(chunks));
      const result = await serial(async () => {
        await t.identity(learner.id);
        if (body.action === "finish_upload") {
          await t.rpc("ssg_exam_verify_upload", {
            p_ticket: body.ticket,
            p_secret: "test-server-secret",
          });
          return { ok: true };
        }
        const data = { ...body };
        delete data.action;
        const result = await t.exam(body.action, data);
        if (body.action === "prepare_upload") {
          tickets.set(result.id, { ...result, size: body.byte_size });
          return {
            ticket: result.id,
            url: `http://127.0.0.1:5317/storage/${result.id}`,
          };
        }
        return result;
      });
      return send(200, "application/json", JSON.stringify(result));
    }
    if (url.pathname.startsWith("/storage/") && req.method === "PUT") {
      const ticket = tickets.get(url.pathname.split("/").at(-1));
      if (!ticket) return send(404, "text/plain", "Unknown reservation");
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const form = await new Request("http://localhost/upload", {
          method: "POST",
          headers: { "Content-Type": req.headers["content-type"] },
          body: Buffer.concat(chunks),
        }).formData(),
        file = form.get("file");
      if (
        !(file instanceof File) ||
        file.size !== ticket.size ||
        !validFileHeader(
          "application/octet-stream",
          new Uint8Array(await file.slice(0, 8).arrayBuffer()),
        )
      )
        return send(400, "text/plain", "Invalid PBIX container");
      await serial(async () => {
        await t.db.exec("reset role");
        await t.db.query(
          "insert into storage.objects(bucket_id,name,metadata) values('course-exam-operations',$1,$2)",
          [
            ticket.object_path,
            JSON.stringify({
              size: file.size,
              mimetype: "application/octet-stream",
            }),
          ],
        );
      });
      return send(200, "application/json", "{}");
    }
    if (url.pathname === "/test/expire" && req.method === "POST") {
      await serial(async () => {
        await t.db.exec("reset role");
        await t.db.query(
          "update ssg_private.exam_attempts set started_at=statement_timestamp()-interval '121 minutes',deadline=statement_timestamp()-interval '1 minute' where enrollment_id=$1 and status='in_progress'",
          [learner.enrollment.id],
        );
        await t.db.query("select ssg_private.exam_expire()");
      });
      return send(200, "text/plain", "Expired fixture attempt");
    }
    if (url.pathname !== "/") return send(404, "text/plain", "Not found");
    const initial = await serial(async () => {
      await t.identity(learner.id);
      return {
        state: await t.exam("state"),
        approvals: (
          await t.db.query(
            "select * from public.course_evidence where enrollment_id=$1",
            [learner.enrollment.id],
          )
        ).rows,
      };
    });
    send(
      200,
      "text/html",
      `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Power BI Assessment — Local Test Environment</title><link rel="stylesheet" href="/style.css"></head><body><main class="frame course-area" style="padding-block:2rem"><p class="eyebrow">LOCAL TEST ENVIRONMENT — FICTIONAL LEARNER</p><h1>Power BI Applied Analytics</h1><p>Real assessment component and database rules. Fixture identity and file provider. This does not test Google consent or live Supabase transfers.</p><div id="root" style="margin-top:2rem"></div><form method="post" action="/test/expire" style="margin-top:3rem"><button class="button button-outline">QA: expire the fixture attempt</button></form></main><script>window.EXAM_FIXTURE=${JSON.stringify(initial).replaceAll("<", "\\u003c")};</script><script src="/fixture.js"></script></body></html>`,
    );
  } catch (error) {
    send(400, "application/json", JSON.stringify({ error: error.message }));
  }
});
server.listen(5317, "127.0.0.1", () =>
  console.log(
    "Isolated assessment UI test: http://127.0.0.1:5317 (fixture auth/storage; no production writes)",
  ),
);
process.on("SIGINT", () =>
  server.close(async () => {
    await t.db.close();
    process.exit(0);
  }),
);
