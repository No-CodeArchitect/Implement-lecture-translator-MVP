import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  const isAdminApi = request.nextUrl.pathname.startsWith("/api/admin/");
  const isMutation = !["GET", "HEAD", "OPTIONS"].includes(request.method);
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  if (isAdminApi && isMutation && ((origin && origin !== request.nextUrl.origin) || fetchSite === "cross-site")) {
    return NextResponse.json(
      { error: { code: "CSRF_REJECTED", message: "Cross-site request rejected" } },
      { status: 403 },
    );
  }

  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(items) {
        items.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        items.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data } = await supabase.auth.getUser();
  const isAdmin = Boolean(data.user && !data.user.is_anonymous);
  if (request.nextUrl.pathname.startsWith("/admin") && request.nextUrl.pathname !== "/admin/login" && !isAdmin) {
    const target = request.nextUrl.clone();
    target.pathname = "/admin/login";
    target.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(target);
  }
  if (request.nextUrl.pathname === "/admin/login" && isAdmin) {
    const target = request.nextUrl.clone();
    target.pathname = "/admin/rooms";
    target.search = "";
    return NextResponse.redirect(target);
  }
  return response;
}

export const config = { matcher: ["/admin/:path*", "/api/admin/:path*"] };
