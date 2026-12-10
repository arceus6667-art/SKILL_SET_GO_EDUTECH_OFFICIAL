import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID,createHmac } from "node:crypto";
import fs from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { signApplication,readApplication,validWebhook } from "../lib/payment-security.ts";

test("Checkout access expires and rejects tampered references",()=>{
 const reference=randomUUID(),secret="test-only-secret",now=1000;
 const token=signApplication(reference,secret,now);
 assert.equal(readApplication(token,secret,now),reference);
 assert.equal(readApplication(token,"wrong",now),null);
 assert.equal(readApplication(token,secret,now+8*86400000),null);
 assert.equal(readApplication(token.replace(reference,randomUUID()),secret,now),null);
});
test("Cashfree webhook authenticates the exact raw body",()=>{
 const raw='{"amount":500}',timestamp="12345",secret="test-only-secret";
 const signature=createHmac("sha256",secret).update(timestamp+raw).digest("base64");
 assert.equal(validWebhook(raw,timestamp,signature,secret),true);
 assert.equal(validWebhook(raw+" ",timestamp,signature,secret),false);
 assert.equal(validWebhook(raw,timestamp,"bad",secret),false);
});
test("Database reserves one fixed-price order, isolates sandbox, and confirms idempotently",async()=>{
 const db=new PGlite();
 try{
 await db.exec("create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;");
 for(const file of ["20261202193117_ssg_foundation.sql","20261202194141_ssg_lookup_indexes.sql"])await db.exec(await fs.readFile("supabase/migrations/"+file,"utf8"));
 await db.exec(await fs.readFile("supabase/seed.sql","utf8"));
 await db.exec(await fs.readFile("supabase/migrations/20261210092637_cashfree_checkout.sql","utf8"));
 await db.exec("insert into ssg_private.gateway_credentials values(pg_catalog.sha256(pg_catalog.convert_to('test-only-secret','UTF8')));");
 const ref=randomUUID();
 await db.query("insert into public.applications(batch_id,domain_id,reference,legal_name,email,phone,country,institution,degree,academic_year) select b.id,d.id,$1,'Test Candidate','test@example.invalid','9999999999','India','Test Institute','BSc','2026' from public.batches b cross join public.internship_domains d limit 1",[ref]);
 async function rpc(action,data,secret="test-only-secret"){return (await db.query("select public.ssg_gateway($1,$2,$3,$4::jsonb) result",[secret,"a".repeat(64),action,JSON.stringify(data)])).rows[0].result;}
 assert.equal((await rpc("payment_prepare",{reference:ref,environment:"production"},"wrong")).status,"limited");
 const p=await rpc("payment_prepare",{reference:ref,environment:"production",amount:1});
 assert.equal(p.status,"ok");
 const repeated=await rpc("payment_prepare",{reference:ref,environment:"production"});assert.equal(repeated.order_id,p.order_id);
 assert.equal((await db.query("select amount_minor from public.payments")).rows[0].amount_minor,50000);
 const sandbox=await rpc("payment_prepare",{reference:ref,environment:"sandbox"});assert.notEqual(sandbox.order_id,p.order_id);
 assert.equal((await rpc("payment_confirm",{order_id:sandbox.order_id,environment:"production"})).status,"not_found");
 await rpc("payment_confirm",{order_id:p.order_id,environment:"production"});await rpc("payment_confirm",{order_id:p.order_id,environment:"production"});
 assert.equal((await db.query("select count(*)::int n from public.audit_logs where action='cashfree.payment_verified'")).rows[0].n,1);
 assert.equal((await rpc("payment_status",{reference:ref,environment:"production"})).status,"paid");
 assert.equal((await rpc("payment_status",{reference:ref,environment:"sandbox"})).status,"ok");
 await rpc("payment_expire",{order_id:p.order_id,environment:"production"});assert.equal((await rpc("payment_status",{reference:ref,environment:"production"})).status,"paid");
 await rpc("payment_expire",{order_id:sandbox.order_id,environment:"sandbox"});const renewed=await rpc("payment_prepare",{reference:ref,environment:"sandbox"});assert.notEqual(renewed.order_id,sandbox.order_id);
 await db.exec("set role anon");await assert.rejects(db.query("select * from public.payments"));await db.exec("reset role");
 }finally{await db.close();}
});
