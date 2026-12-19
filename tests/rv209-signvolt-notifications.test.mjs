import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('opened notification originates from the successfully rendered PDF, not invitation link access',()=>{
 const canvas=read('app/sign-pdf.tsx'),portal=read('app/sign-portal.tsx'),edge=read('supabase/functions/signvolt/index.ts');
 assert.match(canvas,/await render.promise;if\(live\)renderedCallback.current\?\.\(\)/);
 assert.match(portal,/onRendered=\{\(\)=>\{rendered.current=true;setRenderedView\(\{pdf,page,width:renderWidth\}\);void reportDocumentOpened\(\)\}\}/);
 assert.match(portal,/document.visibilityState!=='visible'/);
 assert.match(edge,/if\(action==='document_opened'\)\{const result=await db.rpc\('rv209_document_opened'/);
 assert.ok(edge.indexOf('if(!session||r.session_hash')<edge.indexOf("if(action==='document_opened')"));
});
test('private notification feed has exact counts, opens the exact owned envelope, marks only clicked notice read',()=>{
 const dates=read('app/personal-dates.tsx'),workspace=read('app/realvolt-workspace.tsx'),builder=read('app/signvolt.tsx');
 assert.match(dates,/from\('rv_signvolt_notifications'\).select\('id,envelope_id,event_type,title,signer_name,created_at',\{count:'exact'\}\)/);
 assert.match(dates,/eq\('user_id',userId\).is\('read_at',null\)/);
 assert.match(dates,/eq\('id',n.envelope_id\).eq\('user_id',userId\)/);
 assert.match(dates,/if\(!onOpenSignVolt\(n.envelope_id\)\)return/);
 assert.match(dates,/eq\('id',n.id\).eq\('user_id',userId\).is\('read_at',null\)/);
 assert.match(dates,/notificationItems.push\(\.\.\.signingItems\)/);
 assert.match(dates,/notificationItems.sort/);
 assert.match(workspace,/setNotificationSign\(id\);setPage\('SignVolt'\)/);
 assert.match(builder,/if\(initialEnvelopeId\)void openEnvelope\(initialEnvelopeId\)/);
});
test('signed and completed notifications come from atomic state transitions and are deduplicated',()=>{
 const sql=read('supabase/209_signvolt_notifications.sql');
 assert.match(sql,/event_key text NOT NULL UNIQUE/);
 assert.match(sql,/NEW.status='Signed'/);
 assert.match(sql,/NEW.status='Completed' AND NEW.final_path IS NOT NULL/);
 assert.match(sql,/FORCE ROW LEVEL SECURITY/);
 assert.match(sql,/GRANT UPDATE\(read_at\)/);
 assert.match(sql,/AS RESTRICTIVE/);
 assert.doesNotMatch(sql,/is_brokerage_admin/);
});
