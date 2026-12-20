import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const sql=fs.readFileSync('supabase/225_targeted_document_corrections.sql','utf8');
const review=fs.readFileSync('app/direct-file-review.tsx','utf8');
const upload=fs.readFileSync('app/staged-document-upload.tsx','utf8');
test('request changes only targets unchecked required or submitted optional documents',()=>{
 assert.match(sql,/NOT coalesce\(r\.verified,false\).*NOT coalesce\(r\.rv_waived,false\).*coalesce\(r\.rv_required,true\) OR r\.document_id IS NOT NULL/);
 assert.match(review,/const rejected=.*!r\.verified/);
 assert.match(review,/checked approvals are preserved/);
});
test('replacement is requirement-specific, locked to assigned agent and requires a new stored document',()=>{
 assert.match(sql,/d\.user_id<>auth\.uid\(\)/);
 assert.match(sql,/WHERE id=p_requirement AND deal_id=d\.id FOR UPDATE/);
 assert.match(sql,/NOT r\.rv225_correction_requested OR r\.verified OR r\.rv_waived/);
 assert.match(sql,/f\.id IS NOT DISTINCT FROM r\.document_id/);
 assert.match(sql,/storage\.objects/);
 assert.match(sql,/document_id=f\.id,verified=false,rv225_correction_requested=false WHERE id=r\.id/);
 assert.match(sql,/Approved document is locked during corrections/);
});
test('agent displays the targeted files and blocks resubmission until replacements are saved',()=>{
 assert.match(upload,/corrections=requirements\.filter\(r=>r\.rv225_correction_requested\)/);
 assert.match(upload,/correcting\?corrections\.length===0/);
 assert.match(upload,/p_requirement:r\.id,p_document:saved\.data\.id/);
 assert.match(sql,/OLD\.review_status='Changes requested' AND NEW\.review_status='Submitted' AND EXISTS/);
});
