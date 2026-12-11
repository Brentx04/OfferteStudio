import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Refreshes the Supabase session and keeps the admin area behind a login.
// Public: /login, the client quote page /q/[token] (plus its API routes) and the statement approval page /v/[token].
// A client link is /q/<token>, /q/<token>/factuur, /v/<token>, /v/<token>/factuur or /v/<token>/afdruk;
// a token is 64 lowercase hex.
const CLIENT_LINK = /^\/(q|v)\/([^/]+)(\/[a-z]+)?\/?$/;
const SUBPAGES: Record<string, string[]> = { q: ["/factuur"], v: ["/factuur", "/afdruk"] };

export async function proxy(request: NextRequest) {
  // Malformed client links get a real 404 status here. The pages also call notFound(), but under
  // Cache Components that streams after a 200 header; this check needs no database.
  const link = request.nextUrl.pathname.match(CLIENT_LINK);
  if (link && (!/^[a-f0-9]{64}$/.test(link[2]) || (link[3] && !SUBPAGES[link[1]].includes(link[3])))) {
    return new NextResponse("Deze link bestaat niet.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "x-robots-tag": "noindex" } });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const isPublic = path === "/login" || path.startsWith("/q/") || path.startsWith("/v/");

  if (!user && !isPublic) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (user && path === "/login") {
    return NextResponse.redirect(new URL("/pipeline", request.url));
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
