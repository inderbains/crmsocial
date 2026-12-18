import {actor} from '@/lib/rv-mail-server';
import {boundedJSON} from '@/lib/rv-mail-files-182n';
import {processWelcome} from '@/lib/rv-onboarding-mail-188';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(req:Request){
 try{
  const u=await actor(req),body=await boundedJSON(req,2048),id=String(body.offerId||'');
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return Response.json({error:'Invalid agreement'},{status:400});
  return Response.json(await processWelcome(id,u.id),{headers:{'Cache-Control':'no-store'}});
 }catch{return Response.json({error:'Welcome email not confirmed. Check agreement delivery status.'},{status:503,headers:{'Cache-Control':'no-store'}});}
}
