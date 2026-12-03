import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { createHmac } from "node:crypto";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_PUBLISHABLE_KEY;
export const hasSupabase = Boolean(url && key);
export const hasGateway = hasSupabase && Boolean(process.env.SSG_GATEWAY_SECRET);

export function publicDb() {
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}

export async function sessionDb(mutable = false) {
  if (!url || !key) return null;
  const jar = await cookies();
  return createServerClient(url, key, {
    cookieOptions: { secure: process.env.NODE_ENV === "production", httpOnly: true, sameSite: "lax" },
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (values) => {
        if (mutable) values.forEach(({ name, value, options }) => jar.set(name, value, options));
      },
    },
  });
}

type GatewayResult = { status: string; [key: string]: unknown };

export async function gateway(action: string, data: Record<string, unknown> = {}, rpc = "ssg_gateway"): Promise<GatewayResult> {
  const secret = process.env.SSG_GATEWAY_SECRET;
  const db = publicDb();
  if (!secret || !db) return { status: "unavailable" };
  const request = await headers();
  const ip = request.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const bucket = createHmac("sha256", secret).update(ip).digest("hex");
  const { data: result, error } = await db.rpc(rpc, { p_secret: secret, p_bucket: bucket, p_action: action, p_data: data });
  return error || !result ? { status: "unavailable" } : result as GatewayResult;
}
