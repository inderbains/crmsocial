import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PDFDocument,decodePDFRawStream} from 'pdf-lib';
import {activityCertificatePDF,documentOpenedAt} from '../supabase/functions/_shared/signvolt/certificate.mjs';
import {sha256} from '../supabase/functions/_shared/signvolt/pdf.mjs';

const number='SV-000000000001',sent='2026-12-19T22:52:02.439297+00:00',opened='2026-12-19T22:52:25.123456+00:00',completed='2026-12-19T22:52:42.652018+00:00';
const envelope={title:'Purchase and Sale Agreement',id:'3311011c-5a7d-4c64-acf1-3b072303ff89',sender_email:'agent@example.test',sent_at:sent,completed_at:completed,prepared_sha256:'a'.repeat(64)};
const signer={id:'r',status:'Signed',legal_name:'Alex Client',email:'client@example.test',link_accessed_at:'2026-12-19T22:52:23.794931+00:00',signed_at:completed,ip_address:'192.0.2.1',user_agent:'Example browser 1.0',consent_text:'I agree to use electronic records and signatures.'};
const ev=(recipient_id,created_at,source='signer_pdf_render_report')=>({recipient_id,created_at,details:{source}});
const input={envelope,recipients:[signer],documentNumber:number,finalDigest:'b'.repeat(64),openedEvents:[ev('other',sent),ev('r',sent,'link_access'),ev('r',opened),ev('r','2026-12-20T00:00:00Z')]};
const hex=s=>Buffer.from(s).toString('hex').toUpperCase();
async function inspect(bytes){
 const doc=await PDFDocument.load(bytes);
 const pages=doc.getPages().map(p=>p.node.Contents().asArray().map(ref=>Buffer.from(decodePDFRawStream(doc.context.lookup(ref)).decode()).toString()).join('\n'));
 return {doc,pages,raw:pages.join('\n')};
}
const contains=(raw,value)=>assert.ok(raw.includes(hex(value)),value);
test('branded one-page certificate preserves exact number, completion evidence, both hashes, and limitations',async()=>{
 const a=await activityCertificatePDF(input),b=await activityCertificatePDF(input);
 assert.equal(await sha256(a),await sha256(b));
 const {doc,raw}=await inspect(a);assert.equal(doc.getPageCount(),1);
 for(const v of ['SignVolt','Signing activity certificate',number,envelope.title,envelope.id,envelope.sender_email,'2026-12-19 22:52:02.439297 UTC','2026-12-19 22:52:42.652018 UTC','Alex Client',signer.email,'Invitation link accessed','Document opened','2026-12-19 22:52:25.123456 UTC','Not performed',signer.ip_address,signer.user_agent,signer.consent_text,envelope.prepared_sha256,input.finalDigest,'Page 1 of 1'])contains(raw,v);
 // The actual render report is distinct from invitation-link access.
 assert.equal(documentOpenedAt(signer,input.openedEvents),opened);
 assert.equal(documentOpenedAt(signer,[ev('r',sent,'link_access'),ev('other',opened),ev('r','2026-12-20T00:00:00Z')]),null);
 const {raw:missing}=await inspect(await activityCertificatePDF({...input,openedEvents:[]}));
 contains(missing,'Not recorded');contains(missing,'Not performed');
 assert.ok(!missing.includes(hex('2026-12-19 22:52:25.123456 UTC')));
});
test('long fields and twenty signers paginate with repeated document number and page numbering',async()=>{
 const recipients=Array.from({length:20},(_,i)=>({...signer,id:'r'+i,legal_name:'Signer '+i,email:'signer'+i+'@example.test',user_agent:'Long browser details '.repeat(50),consent_text:signer.consent_text.repeat(4)}));
 const {doc,pages,raw}=await inspect(await activityCertificatePDF({...input,recipients,openedEvents:[]}));
 assert.ok(doc.getPageCount()>3);
 for(const [i,p] of pages.entries()){contains(p,number);contains(p,'Page '+(i+1)+' of '+pages.length);}
 for(const r of recipients){contains(raw,r.legal_name);contains(raw,r.email);}
 contains(raw,input.finalDigest);contains(raw,envelope.prepared_sha256);
 assert.ok(pages.every(p=>p.match(/\d+[.\d]* [\d.]+ Tm/g)?.every(t=>Number(t.split(' ').at(-2))>=31)));
});
test('unsupported audit characters are represented explicitly and unverified signers cannot produce a completed certificate',async()=>{
 const {raw}=await inspect(await activityCertificatePDF({...input,recipients:[{...signer,legal_name:'Name 漢'}]}));
 contains(raw,'Name U+6F22');
 assert.ok(raw.includes(hex('Unsupported characters are shown')));
 await assert.rejects(activityCertificatePDF({...input,recipients:[{...signer,status:'Viewed'}]}),/completed signing activity/);
 await assert.rejects(activityCertificatePDF({...input,finalDigest:'invalid'}),/digests/);
});
test('edge fetches actual document-open evidence only for the finalized envelope and passes recorded PDF digest',()=>{
 const edge=readFileSync(new URL('../supabase/functions/signvolt/index.ts',import.meta.url),'utf8');
 assert.match(edge,/from\('sign_events'\).select\('recipient_id,created_at,details'\).eq\('envelope_id',e.id\).eq\('event','Document opened'\)/);
 assert.match(edge,/activityCertificatePDF\(\{envelope:e,recipients,documentNumber,finalDigest:digest,openedEvents:opened.data\|\|\[\]\}\)/);
});
