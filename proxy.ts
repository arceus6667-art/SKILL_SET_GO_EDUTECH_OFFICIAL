import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { resolveNavigation } from "@/lib/navigation-server";
import { authTransitionPath, workspaceRedirect } from "@/lib/navigation-model";

export async function proxy(request: NextRequest) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  let response = NextResponse.next({ request });
  const pathname = request.nextUrl.pathname;
  if (
    !url ||
    !key ||
    authTransitionPath(pathname) ||
    pathname === "/auth/session" ||
    !request.cookies.getAll().some((cookie) => cookie.name.startsWith("sb-"))
  ) {
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }

  const supabase = createServerClient(url, key, {
    cookieOptions: {
      secure: process.env.NODE_ENV === "production",
      httpOnly: true,
      sameSite: "lax",
    },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(values) {
        values.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        values.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });
  const navigation = await resolveNavigation(supabase);
  const destination = workspaceRedirect(navigation, pathname);
  if (destination) {
    const target = new URL(destination, request.url);
    const redirect = NextResponse.redirect(target);
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    redirect.headers.set("Cache-Control", "private, no-store");
    return redirect;
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

// Refresh the same session before rendering public pages too. API handlers that
// refresh auth own their response cookies; static assets need no session lookup.
export const config = {
  matcher: [
    "/((?!api/|_next/static|_next/image|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|woff2?)$).*)",
  ],
};
