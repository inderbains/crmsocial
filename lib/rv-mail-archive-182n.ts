import {db} from './rv-mail-server';
import type {ResendAttachment} from './rv-resend-server';
// Store attachments in the same authorized parent-message scope, before handing them to Resend.
export async function archiveSentFiles(scope:'personal'|'brokerage',message:string,files:ResendAttachment[]){
 if(!files.length)return;
 const rows=files.map((f,i)=>({position:i,filename:f.filename.replace(/[^A-Za-z0-9._-]/g,'_').slice(0,180),content:f.content}));
 const r=await db().rpc('rv182n_archive_files',{p_personal:scope==='personal'?message:null,p_brokerage:scope==='brokerage'?message:null,p_files:rows});
 if(r.error||r.data!==rows.length)throw new Error('Attachment archive unavailable; email not submitted');
}
export const legacyMailRetired=()=>process.env.RV_LEGACY_MAIL_RETIRED==='true';
