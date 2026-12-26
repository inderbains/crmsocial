import type {db} from './rv-mail-server';
import {AGENT_MEDIA_BUCKET} from './agent-profile';
import type {GuideBranding} from './rv-buyer-guide.mjs';
type Store=ReturnType<typeof db>;
type Image={bytes:Buffer;mime:'image/jpeg'|'image/png'};
export function ownedGuideMediaPath(owner:string,path:unknown):path is string{
 return typeof path==='string'&&path.length<=500&&path.startsWith(owner+'/')&&path.split('/').every(part=>part&&!['.','..'].includes(part)&&/^[A-Za-z0-9._-]+$/.test(part))&&/\.(png|jpe?g|webp)$/i.test(path);
}
async function imageForProfile(s:Store,owner:string,path:unknown,photo:boolean):Promise<Image|undefined>{
 if(!ownedGuideMediaPath(owner,path))return;
 try{
  const response=await s.storage.from(AGENT_MEDIA_BUCKET).download(path);
  if(response.error||!response.data||response.data.size>5_000_000)return;
  const bytes=Buffer.from(await response.data.arrayBuffer());
  if(!bytes.length||bytes.length>5_000_000)return;
  const png=bytes.length>=24&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const jpeg=bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
  const webp=bytes.length>=12&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
  if(!png&&!jpeg&&!webp)return;
  // Next.js already includes optional sharp. Re-encode to strip metadata, constrain
  // dimensions and safely support WebP. If unavailable, omit rather than break mail.
  const {default:sharp}=await import('sharp');
  const source=sharp(bytes,{limitInputPixels:16_000_000,failOn:'error',pages:1}).rotate().resize({width:photo?900:600,height:photo?1100:500,fit:'inside',withoutEnlargement:true});
  const normalized=photo?await source.flatten({background:'#ffffff'}).jpeg({quality:86}).toBuffer():await source.png().toBuffer();
  if(!normalized.length||normalized.length>(photo?2_500_000:1_500_000))return;
  return {bytes:normalized,mime:photo?'image/jpeg':'image/png'};
 }catch{return undefined;}
}
export async function loadGuideAgentMedia(s:Store,owner:string,options:GuideBranding){
 if(!options.headshot&&!options.agentLogo)return {};
 const p=await s.from('agent_workspace_profiles').select('headshot_path,logo_path').eq('user_id',owner).maybeSingle();
 if(p.error||!p.data)return {};
 const [headshot,agentLogo]=await Promise.all([
  options.headshot?imageForProfile(s,owner,p.data.headshot_path,true):undefined,
  options.agentLogo?imageForProfile(s,owner,p.data.logo_path,false):undefined
 ]);
 return {headshot:headshot?.bytes,headshotMime:headshot?.mime,agentLogo:agentLogo?.bytes,agentLogoMime:agentLogo?.mime};
}
