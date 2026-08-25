import { NextResponse, type NextRequest } from 'next/server';

/**
 * This accepts Auth.js' standard cookie names only. Final authorization must be
 * performed by the configured Auth.js session callback and tenant-aware database
 * adapter; no browser-created demo session is accepted here.
 */
function hasAuthJsSession(request: NextRequest) {
  return Boolean(
    request.cookies.get('authjs.session-token') ??
    request.cookies.get('__Secure-authjs.session-token') ??
    request.cookies.get('next-auth.session-token') ??
    request.cookies.get('__Secure-next-auth.session-token'),
  );
}

export function proxy(request: NextRequest) {
  if (!hasAuthJsSession(request)) {
    const signInUrl = new URL('/sign-in', request.url);
    signInUrl.searchParams.set('callbackUrl', request.nextUrl.pathname);
    return NextResponse.redirect(signInUrl);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/workspace/:path*', '/onboarding/:path*'] };
