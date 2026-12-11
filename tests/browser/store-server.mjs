// Loopback-only QA fixture. Actual product Store UI + SQL; simulated Cashfree, never a live payment.
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import { courseTestDb } from "../support/course-db.mjs";
const t = await courseTestDb(),
  learner = await t.learner("Local Test Learner");
const store = (a, d = {}) =>
  t.rpc("ssg_course_store", { p_action: a, p_data: d });
const bundle = await build({
  entryPoints: ["tests/browser/store-entry.tsx"],
  bundle: true,
  write: false,
  platform: "browser",
  format: "iife",
  jsx: "automatic",
  tsconfig: "tsconfig.json",
  alias: {
    "next/link": path.resolve("tests/browser/link.tsx"),
    "next/navigation": path.resolve("tests/browser/navigation.ts"),
    "next/script": path.resolve("tests/browser/script.tsx"),
  },
  define: { "process.env.NODE_ENV": '"development"' },
});
const css = (
  await Promise.all(
    (await fs.readdir(".next/static/chunks"))
      .filter((f) => f.endsWith(".css"))
      .map((f) => fs.readFile(".next/static/chunks/" + f, "utf8")),
  )
).join("\n");
const provider = new Map();
let chain = Promise.resolve();
function serial(fn) {
  const next = chain.then(fn);
  chain = next.catch(() => {});
  return next;
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1:5318"),
    send = (code, type, body) => {
      res.writeHead(code, {
        "Content-Type": type,
        "Cache-Control": "no-store",
      });
      res.end(body);
    };
  try {
    if (url.pathname === "/fixture.js")
      return send(200, "text/javascript", bundle.outputFiles[0].text);
    if (url.pathname === "/style.css") return send(200, "text/css", css);
    if (url.pathname.startsWith("/_next/static/")) {
      const target = path.resolve(
        ".next/static",
        url.pathname.slice("/_next/static/".length),
      );
      if (!target.startsWith(path.resolve(".next/static") + path.sep))
        return send(404, "text/plain", "Not found");
      return send(200, "application/octet-stream", await fs.readFile(target));
    }
    if (req.method === "POST") {
      let body = "";
      for await (const part of req) body += part;
      if (body.length > 16000) throw Error("Too large");
      const input = JSON.parse(body);
      const result = await serial(async () => {
        await t.identity(learner.id);
        if (url.pathname === "/fixture-provider") {
          provider.set(input.id, input.outcome);
          return { ok: true };
        }
        if (input.action === "checkout") {
          const p = await store("prepare", {
            ...input,
            environment: "sandbox",
          });
          if (p.paid) return { paid: true };
          return {
            orderId: p.order_id,
            sessionId: p.order_id,
            mode: "sandbox",
          };
        }
        if (input.action === "confirm") {
          const order = await store("order", { order_id: input.order_id });
          if (provider.get(input.order_id) === "success")
            return t.rpc("ssg_store_confirm", {
              p_secret: "test-server-secret",
              p_order: input.order_id,
              p_environment: "sandbox",
              p_amount: order.purchase.amount_minor,
              p_currency: "INR",
              p_paid: true,
            });
          return {
            paid: false,
            status:
              provider.get(input.order_id) === "failed" ? "closed" : "pending",
          };
        }
        if (input.action === "linkedin") return store("linkedin", input);
        throw Error("Unknown fixture action");
      });
      return send(200, "application/json", JSON.stringify(result));
    }
    const state = await serial(async () => {
      await t.identity(learner.id);
      return store("state");
    });
    return send(
      200,
      "text/html",
      `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Local Store QA — simulated payments</title><link rel="stylesheet" href="/style.css"></head><body><div style="padding:1rem;display:flex;justify-content:space-between"><strong>Skill Set Go · Local QA</strong><button onclick="document.documentElement.classList.toggle('dark')">Toggle theme</button></div><div id="root"></div><dialog id="provider"><h2>Simulated checkout — no money</h2><p>Local UI test only. This is not Cashfree sandbox.</p><button data-outcome="success">Simulate success</button><button data-outcome="failed">Simulate failure</button><button data-outcome="cancel">Cancel checkout</button></dialog><script>window.STORE_FIXTURE=${JSON.stringify(state).replaceAll("<", "\\u003c")};window.Cashfree=()=>({checkout:({paymentSessionId,redirectTarget})=>new Promise(resolve=>{if(redirectTarget!=='_modal')throw Error('Expected modal');const d=document.querySelector('#provider');d.showModal();d.querySelectorAll('button').forEach(b=>b.onclick=async()=>{await fetch('/fixture-provider',{method:'POST',body:JSON.stringify({id:paymentSessionId,outcome:b.dataset.outcome})});d.close();resolve(b.dataset.outcome==='success'?{}:{error:{message:'Checkout cancelled or failed. Try again.'}});});})});</script><script src="/fixture.js"></script></body></html>`,
    );
  } catch (e) {
    send(400, "application/json", JSON.stringify({ error: e.message }));
  }
});
server.listen(5318, "127.0.0.1", () =>
  console.log(
    "Local store QA at http://127.0.0.1:5318 — simulated provider, fixture auth.",
  ),
);
