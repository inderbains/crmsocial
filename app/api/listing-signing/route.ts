import {createHash} from 'node:crypto';
import {actor,db,emailOK} from '@/lib/rv-mail-server';
import {brokerageSender,sendBrokerage} from '@/lib/rv-brokerage-resend-182g';
import {boundedJSON} from '@/lib/rv-mail-files-182n';
export const runtime='nodejs';export const dynamic='force-dynamic';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
type Store=ReturnType<typeof db>;
async function context(req:Request,office:boolean){
 const u=await actor(req),s=db();
 const m=await s.from('brokerage_members').select('brokerage_id,role').eq('user_id',u.id).maybeSingle();if(m.error||!m.data)throw new Error('Brokerage membership required');
 const brokerage=String(m.data.brokerage_id);
 const active=await s.from('office_agents').select('status').eq('user_id',u.id).maybeSingle();
 if(active.error||active.data?.status==='Inactive'||u.banned_until&&Date.parse(u.banned_until)>Date.now())throw new Error('Active workspace required');
 if(office){const check=await s.rpc('rv147_admin',{p_user:u.id,p_brokerage:brokerage});if(m.data.role!=='admin'||check.error||check.data!==true)throw new Error('Brokerage administrator access required');}
 return {u,s,brokerage};
}
async function packageForBoard(s:Store,id:string,brokerage:string){
 if(!uuid.test(id))throw new Error('Invalid signing request');
 const routes=await s.from('rv271_listing_routes').select('envelope_id,deal_id,role,recipient_id,signer_user_id').eq('brokerage_id',brokerage).eq('envelope_id',id);
 if(routes.error||!routes.data?.some(r=>r.role==='realtor')||!routes.data?.some(r=>r.role==='broker'))throw new Error('Completed listing signing package unavailable');
 const e=await s.from('sign_envelopes').select('id,deal_id,user_id,brokerage_id,title,status,final_path,final_sha256,document_number,documents').eq('id',id).eq('brokerage_id',brokerage).eq('status','Completed').maybeSingle();
 if(e.error||!e.data?.final_path||!e.data.final_sha256||!e.data.document_number||!e.data.final_path.startsWith(e.data.user_id+'/'+id+'/completed/'))throw new Error('The fully signed listing PDF is not ready');
 const d=await s.from('deal_files').select('id,address,kind,user_id,brokerage_id,rv_deleted_at,rv_stage').eq('id',e.data.deal_id).eq('brokerage_id',brokerage).eq('user_id',e.data.user_id).eq('kind','Listing').is('rv_deleted_at',null).maybeSingle();
 const listing=d.data;if(d.error||!listing||['Archived','Collapsed'].includes(listing.rv_stage)||routes.data.some(r=>r.deal_id!==listing.id))throw new Error('Listing is no longer available');
 const recipients=await s.from('sign_recipients').select('id,status').eq('envelope_id',id);
 if(recipients.error||!recipients.data?.length||recipients.data.some(r=>r.status!=='Signed')||routes.data.some(r=>!recipients.data.some(x=>x.id===r.recipient_id)))throw new Error('All listing signers must finish first');
 return {e:e.data,d:listing};
}
async function delivery(s:Store,id:string,brokerage:string){
 const record=await s.from('rv271_board_deliveries').select('recipient,final_sha256,created_at').eq('envelope_id',id).eq('brokerage_id',brokerage).maybeSingle();
 if(record.error)throw record.error;
 if(!record.data)return null;
 const r=await s.from('rv_brokerage_mail_log').select('recipient,status,created_at,provider_id').eq('brokerage_id',brokerage).eq('request_id',id).maybeSingle();
 if(r.error)throw r.error;
 if(r.data&&r.data.recipient!==record.data.recipient)throw new Error('Board submission needs reconciliation');
 return {recipient:record.data.recipient,status:r.data?.status||'not started',created_at:r.data?.created_at||record.data.created_at};
}
export async function GET(req:Request){try{
 const url=new URL(req.url),deal=url.searchParams.get('deal'),office=!deal;const {u,s,brokerage}=await context(req,office);
 if(deal){if(!uuid.test(deal))throw new Error('Invalid listing');const owned=await s.from('deal_files').select('id').eq('id',deal).eq('kind','Listing').eq('user_id',u.id).eq('brokerage_id',brokerage).is('rv_deleted_at',null).maybeSingle();if(owned.error||!owned.data)throw new Error('Listing unavailable');}
 const base=s.from('rv271_listing_routes').select('envelope_id,role,recipient_id,signer_user_id,deal_id').eq('brokerage_id',brokerage);
 const routes=await (deal?base.eq('deal_id',deal):base.eq('role','broker')).limit(200);if(routes.error)throw routes.error;
 const ids=[...new Set((routes.data||[]).map(r=>r.envelope_id))];
 const settings=office?await s.from('rv271_board_settings').select('board_email').eq('brokerage_id',brokerage).maybeSingle():null;
 if(settings?.error)throw settings.error;
 if(!ids.length)return reply({rows:[],boardEmail:settings?.data?.board_email||''});
 const envelopes=await s.from('sign_envelopes').select('id,deal_id,title,status,expires_at,final_sha256,document_number,documents,created_at,user_id').eq('brokerage_id',brokerage).in('id',ids).order('created_at',{ascending:false}).limit(100);if(envelopes.error)throw envelopes.error;
 const rows=await Promise.all((envelopes.data||[]).filter(e=>office?['Sent','Completed'].includes(e.status):e.user_id===u.id).map(async e=>{
  const [rs,parties]=await Promise.all([s.from('sign_recipients').select('id,name,status,signing_order').eq('envelope_id',e.id).order('signing_order'),s.from('rv271_listing_routes').select('role,recipient_id,signer_user_id').eq('envelope_id',e.id).eq('brokerage_id',brokerage)]);
  if(rs.error||parties.error)throw new Error('Listing signers unavailable');
  const next=rs.data?.find(r=>r.status!=='Signed');const role=parties.data?.find(r=>r.recipient_id===next?.id);
  const myTurn=e.status==='Sent'&&Date.parse(e.expires_at)>Date.now()&&role?.signer_user_id===u.id&&next?.status!=='Declined';
  const canSend=e.status==='Completed'&&!!e.final_sha256&&!!e.document_number&&parties.data?.some(r=>r.role==='realtor')&&parties.data?.some(r=>r.role==='broker')&&rs.data?.every(r=>r.status==='Signed');
  // Office never receives other agents' drafts, earlier client identities, or
  // pending packages not assigned to this administrator.
  if(office&&!myTurn&&!canSend)return null;
  const sent=canSend?await delivery(s,e.id,brokerage):null;
  return {id:e.id,title:e.title,status:e.status,nextRole:next?(role?.role||'client'):null,myTurn,canSend,documentNumber:e.document_number,hash:e.final_sha256,documents:(e.documents||[]).map((d:{name:string})=>d.name),delivery:sent};
 }));
 return reply({rows:rows.filter(Boolean),boardEmail:settings?.data?.board_email||''});
 }catch(err){return reply({error:err instanceof Error?err.message:'Listing signing unavailable'},400)}}
export async function POST(req:Request){try{
 const {u,s,brokerage}=await context(req,true),b=await boundedJSON(req,12000);
 if(b.action==='configure'){
  const email=String(b.email||'').trim().toLowerCase();if(!emailOK(email))throw new Error('Enter the board’s authorized email address');
  const r=await s.from('rv271_board_settings').upsert({brokerage_id:brokerage,board_email:email,updated_by:u.id,updated_at:new Date().toISOString()},{onConflict:'brokerage_id'});if(r.error)throw r.error;return reply({boardEmail:email});
 }
 const id=String(b.envelopeId||'');const {e,d}=await packageForBoard(s,id,brokerage);
 if(b.action==='preview'){const r=await s.storage.from('signvolt-files').createSignedUrl(e.final_path,120);if(r.error)throw r.error;return reply({url:r.data.signedUrl});}
 if(b.action!=='send'||b.confirm!==true||b.hash!==e.final_sha256)throw new Error('Review and confirm this completed listing package first');
 const config=await s.from('rv271_board_settings').select('board_email').eq('brokerage_id',brokerage).maybeSingle();
 const to=config.data?.board_email;if(config.error||!to||!emailOK(to)||b.destination!==to)throw new Error('Configure and confirm the current board email address');
 const previous=await delivery(s,id,brokerage);
 if(previous?.status==='accepted')return reply({status:'accepted',recipient:previous.recipient});
 if(previous&&previous.recipient!==to)throw new Error('Existing submission destination differs. Review the office Sent history.');
 if(previous&&previous.status!=='not started')throw new Error('An email attempt already exists. Check the office Sent history before retrying.');
 const file=await s.storage.from('signvolt-files').download(e.final_path);
 if(file.error||!file.data)throw new Error('Completed PDF unavailable');
 const bytes=Buffer.from(await file.data.arrayBuffer());
 if(bytes.length>10*1024*1024||bytes.subarray(0,5).toString()!=='%PDF-')throw new Error('Signed PDF exceeds the 10 MB mailbox limit or is not a PDF');
 if(createHash('sha256').update(bytes).digest('hex')!==e.final_sha256)throw new Error('Signed PDF integrity check failed');
 const path=e.user_id+'/'+d.id+'/signvolt-'+id+'.pdf';
 const exists=await s.from('deal_documents').select('id').eq('deal_id',d.id).eq('path',path).maybeSingle();if(exists.error)throw exists.error;
 // Retain the exact signed bytes with the original listing before any external send.
 const stored=await s.storage.from('transaction-files').upload(path,bytes,{contentType:'application/pdf',upsert:true});if(stored.error)throw stored.error;
 if(!exists.data){const linked=await s.from('deal_documents').upsert({deal_id:d.id,path,name:'Signed listing document kit — '+d.address+'.pdf'},{onConflict:'path',ignoreDuplicates:true});if(linked.error)throw linked.error;}
 const sender=await brokerageSender(u.id,brokerage);
 const reserved=await s.from('rv271_board_deliveries').upsert({envelope_id:id,brokerage_id:brokerage,recipient:to,final_sha256:e.final_sha256,actor_id:u.id},{onConflict:'envelope_id',ignoreDuplicates:true});if(reserved.error)throw reserved.error;
 const claim=await s.from('rv271_board_deliveries').select('recipient,final_sha256').eq('envelope_id',id).eq('brokerage_id',brokerage).single();
 if(claim.error||claim.data.recipient!==to||claim.data.final_sha256!==e.final_sha256)throw new Error('Submission destination or file changed');
 const subject=('Signed listing documents — '+d.address).replace(/[\r\n]/g,' ').slice(0,240);
 // The existing shared brokerage mailbox reserves an immutable request ID,
 // archives the attachment and records provider acceptance. Never retry an
 // uncertain provider attempt automatically; the envelope ID is the stable key.
 const result=await sendBrokerage(u.id,brokerage,sender.email,to,subject,'Hello,\n\nPlease find attached the completed signed listing documents for '+d.address+'.\n\nRealVolt reference: '+e.document_number+'\n\nThank you.',id,[{filename:'Signed_listing_'+String(e.document_number).replace(/[^A-Za-z0-9_-]/g,'_')+'.pdf',content:bytes.toString('base64')}]);
 if(result.status!=='accepted')throw new Error('Board email acceptance not confirmed');
 return reply({status:'accepted',recipient:to});
 }catch(err){return reply({error:err instanceof Error?err.message:'Board submission unavailable'},400)}}
