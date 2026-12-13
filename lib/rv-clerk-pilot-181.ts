/** Server-only settings. Never use the service-role key in the Clerk pilot. */
export function clerkPilotOrigin(): string | null {
  if (process.env.RV_CLERK_PILOT_ENABLED !== 'true' ||
      !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith('pk_test_') ||
      !process.env.CLERK_SECRET_KEY?.startsWith('sk_test_')) return null;
  try {
    const url = new URL(process.env.RV_CLERK_PILOT_ORIGIN || '');
    const local = ['localhost','127.0.0.1'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return null;
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    // The existing Hostinger app is served at the root. Do not assume a subpath.
    if (process.env.NEXT_PUBLIC_BASE_PATH) return null;
    return url.origin;
  } catch { return null; }
}
