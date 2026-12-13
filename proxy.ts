import type { NextRequest, NextFetchEvent } from 'next/server';
import { NextResponse } from 'next/server';
import { clerkMiddleware } from '@clerk/nextjs/server';
import { rewriteAgentWebsite } from './lib/rv-agent-site/routing';
import { clerkPilotOrigin } from './lib/rv-clerk-pilot-181';

// Existing public agent-site routing stays unchanged outside the pilot.
export function proxy(request: NextRequest, event: NextFetchEvent) {
  const path = request.nextUrl.pathname;
  if (path === '/clerk-pilot' || path.startsWith('/clerk-pilot/')) {
    const origin = clerkPilotOrigin();
    if (!origin || request.headers.get('host')?.toLowerCase() !== new URL(origin).host.toLowerCase()) {
      return new NextResponse('Not found', { status: 404 });
    }
    return clerkMiddleware({ authorizedParties: [origin] })(request, event);
  }
  return rewriteAgentWebsite(request) || NextResponse.next();
}
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
