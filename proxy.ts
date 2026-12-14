import type { NextRequest, NextFetchEvent } from 'next/server';
import { NextResponse } from 'next/server';
import { clerkMiddleware } from '@clerk/nextjs/server';
import { rewriteAgentWebsite } from './lib/rv-agent-site/routing';
import { clerkProductionVerificationOrigin } from './lib/rv-clerk-production-183';
import { clerkPilotOrigin } from './lib/rv-clerk-pilot-181';

export function proxy(request: NextRequest, event: NextFetchEvent) {
  const path = request.nextUrl.pathname;

  // Production identity verification is isolated from the legacy development bridge.
  if (path === '/clerk-production' || path.startsWith('/clerk-production/')) {
    const origin = clerkProductionVerificationOrigin();
    if (!origin || request.headers.get('host')?.toLowerCase() !== new URL(origin).host) {
      return new NextResponse('Not found', {status: 404});
    }
    return clerkMiddleware({authorizedParties: [origin]})(request, event);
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
