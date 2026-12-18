import type { NextRequest, NextFetchEvent } from 'next/server';
import { NextResponse } from 'next/server';
import { clerkMiddleware } from '@clerk/nextjs/server';
import { rewriteAgentWebsite } from './lib/rv-agent-site/routing';
import { clerkProductionVerificationOrigin, originalWorkspaceLoginEnabled, clerkMembershipPilotEnabled } from './lib/rv-clerk-production-183';
import { clerkPilotOrigin } from './lib/rv-clerk-pilot-181';
import { isLegacyLoginEntry, mainLoginPilotAvailable } from './lib/rv-clerk-routing-183b';

export function proxy(request: NextRequest, event: NextFetchEvent) {
  const path = request.nextUrl.pathname;

  // Production identity verification is isolated from the legacy development bridge.
  if (path === '/clerk-production' || path.startsWith('/clerk-production/')) {
    const origin = clerkProductionVerificationOrigin();
    if (!origin || request.headers.get('host')?.toLowerCase() !== new URL(origin).host) {
      return new NextResponse('Not found', {status: 404});
    }
    // This exact endpoint verifies its explicit bearer token independently.
    if (path.replace(/\/$/, '') === '/clerk-production/status') return NextResponse.next();
    return clerkMiddleware({authorizedParties: [origin]})(request, event);
  }

  // Only the opted-in canonical OAuth callback is public. All other old pilot routes stay gated.
  if (/^\/login\/callback\/?$/.test(path) &&
      request.headers.get('host')?.toLowerCase() === 'realvolt.ca' &&
      (request.method === 'GET' || request.method === 'HEAD')) {
    return originalWorkspaceLoginEnabled() ? NextResponse.next() : new NextResponse('Not found', {status: 404});
  }

  // Canonical login uses the existing Supabase session, including OAuth callbacks.
  // Keep the old middleware only for the explicitly enabled development pilot.
  if (/^\/login\/?$/.test(path) &&
      request.headers.get('host')?.toLowerCase() === 'realvolt.ca' &&
      (request.method === 'GET' || request.method === 'HEAD') &&
      !mainLoginPilotAvailable()) {
    if (originalWorkspaceLoginEnabled() && request.nextUrl.searchParams.get('method') !== 'email') {
      return clerkMiddleware({authorizedParties:['https://realvolt.ca']})(request,event);
    }
    return NextResponse.next();
  }

  // Initialize Clerk's context for the opted-in workspace; do not require
  // a Clerk session or change any Supabase authorization or data access.
  if (/^\/workspace\/?$/.test(path) &&
      request.headers.get('host')?.toLowerCase() === 'realvolt.ca' &&
      (request.method === 'GET' || request.method === 'HEAD') &&
      originalWorkspaceLoginEnabled()) {
    return clerkMiddleware({authorizedParties:['https://realvolt.ca']})(request,event);
  }

  // During the approved Clerk pilot, canonical Get Started must not offer legacy self-signup.
  if (path === '/' && request.headers.get('host')?.toLowerCase() === 'realvolt.ca' &&
      (request.method === 'GET' || request.method === 'HEAD') && clerkMembershipPilotEnabled() &&
      (request.nextUrl.searchParams.get('rv_legacy_signup') === '1' || request.nextUrl.searchParams.get('rv_brokerage') === 'register')) {
    const plan = request.nextUrl.searchParams.get('rv_brokerage') === 'register' ? 'brokerage' : 'agent';
    const response = NextResponse.redirect(new URL('/register/?plan='+plan,'https://realvolt.ca'),307);
    response.headers.set('Cache-Control','no-store');
    return response;
  }

  // Do not replace working registration until new membership activation is enabled.
  if (/^\/register\/?$/.test(path) &&
      request.headers.get('host')?.toLowerCase() === 'realvolt.ca' &&
      (request.method === 'GET' || request.method === 'HEAD') &&
      clerkMembershipPilotEnabled()) {
    return clerkMiddleware({authorizedParties:['https://realvolt.ca']})(request,event);
  }

  // Recover stale login links without opening disabled pilot/bridge endpoints.
  // Use the canonical host, never an untrusted request URL or redirect parameter.
  if (request.headers.get('host')?.toLowerCase() === 'realvolt.ca' &&
      (request.method === 'GET' || request.method === 'HEAD') &&
      isLegacyLoginEntry(path) && !mainLoginPilotAvailable()) {
    const registration = path.replace(/\/$/, '') === '/register';
    const target = new URL(registration ? (request.nextUrl.searchParams.get('plan') === 'brokerage' ? '/?rv_brokerage=register' : '/?rv_legacy_signup=1') : '/?rv_legacy_login=1', 'https://realvolt.ca');
    const response = NextResponse.redirect(target, 307);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }

  const authRoutes = [
    '/clerk-pilot',
    '/login',
    '/register',
    '/logout',
  ];

  if (authRoutes.some(base =>
    path === base || path.startsWith(base + '/')
  )) {
    const origin = clerkPilotOrigin();

    if (
      !origin ||
      request.headers.get('host')?.toLowerCase() !==
      new URL(origin).host.toLowerCase()
    ) {
      return new NextResponse('Not found', { status: 404 });
    }

    return clerkMiddleware({
      authorizedParties: [origin]
    })(request, event);
  }

  return rewriteAgentWebsite(request) || NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)']
};
