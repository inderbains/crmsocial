import {NextRequest,NextResponse} from 'next/server';
import {createHash,timingSafeEqual} from 'node:crypto';
import {runAutomationBatch} from '../../../../lib/rv-crm-automation-worker';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(body:Record<string,unknown>,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
const sameSecret=(actual:string,expected:string)=>{
  const a=createHash('sha256').update(actual).digest();
  const b=createHash('sha256').update(expected).digest();
  return timingSafeEqual(a,b);
};

export async function POST(request:NextRequest){
  const secret=process.env.REALVOLT_AUTOMATION_CRON_SECRET;
  const supplied=request.headers.get('authorization')||'';
  if(!secret || secret.length < 24)return reply({error:'Automation cron secret is not configured (minimum 24 characters)'},503);
  if(!supplied.startsWith('Bearer ')||!sameSecret(supplied.slice(7),secret))return reply({error:'Not authorized'},401);
  return runAutomationBatch();
}
