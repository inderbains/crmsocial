// Device-local convenience only. A link permits access to one invitation, not
// retrieval of somebody's reusable signature from the server.
export type MarkKind='signature'|'initials';
export type RememberedMarks={name:string;signature?:string;initials?:string};
type MarkStore=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
const canon=(name:string)=>name.trim().toLowerCase().replace(/\s+/g,' ');
export const sameSignerName=(a:string,b:string)=>!!canon(a)&&canon(a)===canon(b);
function validMark(value:unknown):value is string {
 return typeof value==='string'&&value.length>0&&value.length<=220000&&
   (value.startsWith('data:')?/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(value):value.length<=2000);
}
export async function rememberedMarkKey(email:string):Promise<string>{
 const normalized=email.trim().toLowerCase();
 if(!normalized||!globalThis.crypto?.subtle)throw new Error('Private device storage unavailable');
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(normalized));
 return 'sv208-mark-'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
export function readRememberedMarks(store:MarkStore,key:string):RememberedMarks|null{
 try{
  if(!key)return null;
  const value=JSON.parse(store.getItem(key)||'null');
  if(!value||typeof value.name!=='string'||!value.name.trim()||value.name.length>150)return null;
  const marks:RememberedMarks={name:value.name};
  for(const kind of ['signature','initials'] as const)if(validMark(value[kind]))marks[kind]=value[kind];
  return marks.signature||marks.initials?marks:null;
 }catch{return null}
}
export function updateRememberedMark(store:MarkStore,key:string,name:string,kind:MarkKind,value:string,remember:boolean):RememberedMarks|null{
 if(!key)return null;
 const old=readRememberedMarks(store,key);
 if(!remember&&!old)return null;
 // Do not overwrite marks for another person using a shared email unless the
 // current signer explicitly opts in with their own name.
 if(!remember&&old&&!sameSignerName(old.name,name))return old;
 const marks:RememberedMarks=old&&sameSignerName(old.name,name)?{...old}:{name:name.trim()};
 if(remember){if(!name.trim()||name.length>150||!validMark(value))throw new Error('Signature could not be remembered');marks[kind]=value}
 else delete marks[kind];
 if(marks.signature||marks.initials){store.setItem(key,JSON.stringify(marks));return marks}
 store.removeItem(key);return null;
}
