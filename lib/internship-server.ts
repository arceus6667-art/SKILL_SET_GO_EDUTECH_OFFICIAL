import "server-only";
import { sessionDb } from "@/lib/supabase/server";
export async function internshipAction(
  action: string,
  data: Record<string, unknown> = {},
  mutable = false,
) {
  const db = await sessionDb(mutable);
  if (!db || (await db.auth.getUser()).data.user?.email_confirmed_at == null)
    throw Error("Sign in with your allotted account to continue.");
  const result = await db.rpc("ssg_internship", {
    p_action: action,
    p_data: data,
  });
  if (result.error) {
    console.error("Internship operation failed", {
      action,
      code: result.error.code,
    });
    throw Error("Your update could not be saved. Check the details and retry.");
  }
  if (!result.data) throw Error("This record is unavailable.");
  return result.data;
}
