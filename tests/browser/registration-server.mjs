// Isolated, loopback-only QA. Auth accounts are fixtures; course registration uses actual SQL.
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import { courseTestDb } from "../support/course-db.mjs";
import {
  workspaceNavigation,
  workspaceHome,
  workspaceRedirect,
} from "../../lib/navigation-model.ts";
import { courseRegistration } from "../../lib/course-registration.ts";
import { coursePortal } from "../../lib/course-model.ts";
const t = await courseTestDb(),
  learner = await t.learner("Local Student", false);
const bundle = await build({
  entryPoints: ["tests/browser/registration-entry.tsx"],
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
let chain = Promise.resolve(),
  failNext = false;
function serial(fn) {
  const next = chain.then(fn);
  chain = next.catch(() => {});
  return next;
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1:5319"),
    account = (req.headers.cookie || "").match(
      /qa-account=(learner|admin)/,
    )?.[1];
  const send = (status, type, body) => {
    res.writeHead(status, {
      "Content-Type": type,
      "Cache-Control": "private, no-store",
    });
    res.end(body);
  };
  const redirect = (target) => {
    res.writeHead(303, { Location: target, "Cache-Control": "no-store" });
    res.end();
  };
  try {
    if (url.pathname === "/fixture.js")
      return send(200, "text/javascript", bundle.outputFiles[0].text);
    if (url.pathname === "/logo.webp")
      return send(200, "image/webp", await fs.readFile("public/logo.webp"));
    if (url.pathname === "/style.css")
      return send(
        200,
        "text/css",
        (
          await Promise.all(
            (await fs.readdir(".next/static/chunks"))
              .filter((f) => f.endsWith(".css"))
              .map((f) => fs.readFile(".next/static/chunks/" + f, "utf8")),
          )
        ).join("\n"),
      );
    if (url.pathname.startsWith("/_next/static/")) {
      const target = path.resolve(
        ".next/static",
        url.pathname.slice("/_next/static/".length),
      );
      if (!target.startsWith(path.resolve(".next/static") + path.sep))
        return send(404, "text/plain", "Not found");
      return send(200, "application/octet-stream", await fs.readFile(target));
    }
    if (req.method === "POST" && url.pathname === "/fixture/login") {
      let text = "";
      for await (const part of req) text += part;
      const next = new URLSearchParams(text).get("account");
      if (!["learner", "admin"].includes(next))
        throw Error("Unknown test account");
      res.setHeader(
        "Set-Cookie",
        `qa-account=${next}; HttpOnly; SameSite=Lax; Path=/`,
      );
      return redirect("/auth/callback");
    }
    if (req.method === "POST" && url.pathname === "/fixture/logout") {
      res.setHeader("Set-Cookie", "qa-account=; Max-Age=0; HttpOnly; Path=/");
      return redirect("/courses");
    }
    if (req.method === "POST" && url.pathname === "/fixture/fail-once") {
      failNext = true;
      return redirect(courseRegistration);
    }
    const state = await serial(async () => {
      if (!account)
        return { nav: { kind: "public", key: "guest" }, registration: null };
      await t.identity(
        account === "admin" ? t.staff : learner.id,
        account === "admin" ? "aal2" : "aal1",
      );
      const registration =
        account === "learner"
          ? await t.rpc("ssg_course_registration", {
              p_action: "state",
              p_data: {},
            })
          : null;
      return {
        nav: workspaceNavigation({
          id: account,
          roles: account === "admin" ? ["administrator"] : [],
          active: account === "admin",
          course: Boolean(registration),
          registered: Boolean(registration?.completed),
          internship: false,
          aal2: account === "admin",
        }),
        registration,
      };
    });
    if (url.pathname === "/api/navigation")
      return send(200, "application/json", JSON.stringify(state.nav));
    if (req.method === "POST" && url.pathname === "/auth/session")
      return send(
        200,
        "application/json",
        JSON.stringify({ destination: workspaceHome(state.nav) }),
      );
    if (req.method === "POST" && url.pathname === "/api/courses/registration") {
      let body = "";
      for await (const part of req) body += part;
      if (body.length > 12000) throw Error("Too large");
      if (failNext) {
        failNext = false;
        return send(
          503,
          "application/json",
          JSON.stringify({
            error:
              "Simulated save failure. Your entered details are retained; retry.",
          }),
        );
      }
      const result = await serial(async () => {
        await t.identity(learner.id);
        if (account !== "learner") throw Error("Student sign-in required");
        return t.rpc("ssg_course_registration", {
          p_action: "complete",
          p_data: JSON.parse(body),
        });
      });
      return send(200, "application/json", JSON.stringify(result));
    }
    let view =
      url.pathname === "/auth/callback"
        ? "callback"
        : url.pathname === courseRegistration
          ? "registration"
          : url.pathname === coursePortal
            ? "portal"
            : url.pathname === "/admin"
              ? "admin"
              : "public";
    if (view === "portal" && !state.registration?.completed)
      return redirect(account ? courseRegistration : "/courses");
    if (view === "registration" && state.registration?.completed && url.searchParams.get("edit") !== "1")
      return redirect(coursePortal + "?tab=home");
    const workspace = workspaceRedirect(state.nav, url.pathname);
    if (workspace) return redirect(workspace);
    return send(
      200,
      "text/html",
      `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Local registration & navigation QA</title><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script>window.REGISTRATION_FIXTURE=${JSON.stringify({ ...state, view }).replaceAll("<", "\\u003c")}</script><script src="/fixture.js"></script></body></html>`,
    );
  } catch (e) {
    send(400, "application/json", JSON.stringify({ error: e.message }));
  }
});
server.listen(Number(process.env.QA_PORT || 5319), "127.0.0.1", () =>
  console.log(
    "Local registration/navigation QA at http://127.0.0.1:5319 — test accounts, no hosted Google login.",
  ),
);
