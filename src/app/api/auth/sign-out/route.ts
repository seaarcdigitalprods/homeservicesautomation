import { NextResponse } from 'next/server';

const sessionCookieNames = [
  'authjs.session-token',
  '__Secure-authjs.session-token',
  'next-auth.session-token',
  '__Secure-next-auth.session-token',
];

export async function POST(request: Request) {
  const response = NextResponse.redirect(new URL('/sign-in', request.url), {
    status: 303,
  });
  for (const name of sessionCookieNames) response.cookies.delete(name);
  return response;
}
