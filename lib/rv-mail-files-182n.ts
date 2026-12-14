import type {ResendAttachment} from './rv-resend-server';
export const COMPOSE_LIMIT=5*1024*1024;
export const COMPOSE_COUNT=5;
export function parseComposeFiles(value:unknown):ResendAttachment[]{
 if(value===undefined)return [];
 if(!Array.isArray(value)||value.length>COMPOSE_COUNT)throw new Error('Attach up to five PDF, JPEG or PNG files');
 let total=0;
 return value.map(a=>{
  if(!a||typeof a.filename!=='string'||typeof a.content!=='string'||a.filename.length>180||!a.filename||! /^[A-Za-z0-9._-]+$/.test(a.filename)||a.content.length>Math.ceil(COMPOSE_LIMIT/3)*4||! /^[A-Za-z0-9+/]+={0,2}$/.test(a.content))throw new Error('Invalid attachment');
  const bytes=Buffer.from(a.content,'base64');total+=bytes.length;
  if(!bytes.length||bytes.toString('base64')!==a.content||total>COMPOSE_LIMIT)throw new Error('Attachments exceed 5 MB combined or are invalid');
  const name=a.filename.toLowerCase();
  const pdf=name.endsWith('.pdf')&&bytes.subarray(0,5).toString()==='%PDF-';
  const png=name.endsWith('.png')&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const jpg=/\.jpe?g$/.test(name)&&bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
  if(!pdf&&!png&&!jpg)throw new Error('Attachment must be a PDF, JPEG or PNG with matching file content');
  return {filename:a.filename,content:a.content};
 });
}
export async function boundedJSON(req:Request,limit:number):Promise<any>{
 const size=req.headers.get('content-length');if(size&&(!/^\d+$/.test(size)||Number(size)>limit))throw new Error('Request too large');
 if(!req.body)throw new Error('Missing request');const r=req.body.getReader();let n=0;const chunks:Uint8Array[]=[];
 while(true){const v=await r.read();if(v.done)break;n+=v.value.length;if(n>limit){await r.cancel();throw new Error('Request too large');}chunks.push(v.value);}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
