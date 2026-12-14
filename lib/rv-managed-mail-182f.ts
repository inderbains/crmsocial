import {db} from './rv-mail-server';
export type ManagedIdentity={id:string;email:string;display_name:string;kind:string};
export const pilotMail=(owner:string)=>!!process.env.RV_RESEND_PILOT_USER_ID?.trim()&&owner===process.env.RV_RESEND_PILOT_USER_ID.trim();
export async function personalSender(owner:string):Promise<ManagedIdentity>{
 const r=await db().rpc('rv182d_sender_options',{p_user:owner});
 const rows=(r.data||[]) as ManagedIdentity[];
 const eligible=rows.filter(x=>x.kind==='personal'&&x.email.endsWith('@realvolt.ca'));
 if(r.error||eligible.length!==1)throw new Error('Managed sender unavailable');
 return eligible[0];
}

export async function provisionManaged(owner:string,brokerage:string|null=null){
 const r=await db().rpc('rv182i_provision',{p_user:owner,p_brokerage:brokerage});
 if(r.error||!r.data)throw new Error('Mailbox setup unavailable or not authorized');
 return String(r.data);
}
