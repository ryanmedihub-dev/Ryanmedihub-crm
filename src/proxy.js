import { withAuth } from "next-auth/middleware";
import { NextResponse } from "next/server";
import { ROLE_ROUTES } from "@/lib/roleRoutes";

const ROLE_HOME = ROLE_ROUTES;

const ROLE_ALLOWED_PREFIXES = {
  "super-admin": ["/super-admin", "/admin", "/sales", "/reception", "/collab", "/surgery", "/counsellor", "/stocks", "/hr", "/hr-admin", "/owner"],
  
  
  owner:         ["/owner"],
  admin:         ["/admin", "/stocks"],
  sales:         ["/sales"],
  reception:     ["/reception"],
  collab:        ["/collab"],
  surgery:       ["/surgery"],
  counsellor:    ["/counsellor"],
  stock:         ["/stocks"],
  hr:            ["/hr"],
  "hr-admin":    ["/hr-admin"],
};

export default withAuth(
  function middleware(req) {
    const token    = req.nextauth.token;
    const pathname = req.nextUrl.pathname;
    const role     = token?.role;

    if (role === "super-admin") return NextResponse.next();

    const allowed = ROLE_ALLOWED_PREFIXES[role] || [];
    const canAccess = allowed.some((p) => pathname === p || pathname.startsWith(p + "/"));

    if (!canAccess) {
      const home = ROLE_HOME[role] || "/login";
      return NextResponse.redirect(new URL(home, req.url));
    }

    return NextResponse.next();
  },
  {
    callbacks: {
      authorized: ({ token }) => !!token,
    },
  }
);

export const config = {
  matcher: [
    "/admin/:path*",
    "/super-admin/:path*",
    "/owner/:path*",
    "/sales/:path*",
    "/reception/:path*",
    "/collab/:path*",
    "/surgery/:path*",
    "/counsellor/:path*",
    "/stocks/:path*",
    "/hr/:path*",
    "/hr-admin/:path*",
  ],
};
