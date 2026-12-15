import { NextResponse } from 'next/server';
import { runStagingAction } from '../../../lib/rv-clerk-staging-184a';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  const result = await runStagingAction(request,process.env);
  return NextResponse.json(result.body,{status:result.status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
