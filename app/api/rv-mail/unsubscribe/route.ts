import {unsubscribe} from '@/lib/rv-mail-consent';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
function page(body:string,status=200){return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><title>RealVolt email preferences</title><main><h1>Email preferences</h1>'+body+'</main></html>',{status,headers});}
export async function GET(req:Request){const token=new URL(req.url).searchParams.get('t')||'';if(!/^[A-Za-z0-9+/=\.]{1,2048}$/.test(token))return page('<p>Invalid unsubscribe link.</p>',400);return page('<p>Stop receiving marketing messages from this sender.</p><form method="post"><input type="hidden" name="t" value="'+token+'"><button type="submit">Unsubscribe</button></form>');}
export async function POST(req:Request){try{const raw=await req.text();if(raw.length>8192)return page('<p>Invalid request.</p>',400);await unsubscribe(new URLSearchParams(raw).get('t')||'');return page('<p>You have unsubscribed from marketing messages from this sender.</p>');}catch{return page('<p>Unable to process this request. Contact the sender to unsubscribe.</p>',400);}}
