// Shared by closing-packet and the authenticated brokerage mail bridge.
export const CLOSING_PACKET_BUCKET = 'rv-closing-mail-packets';
export const MAX_PACKET_BYTES = 15 * 1024 * 1024;
export const MAX_ATTACHMENTS_BYTES = 10 * 1024 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function closingPacketPath(brokerageId, dealId, side, hash) {
  if (!uuid.test(brokerageId) || !uuid.test(dealId) || !['buyer','seller'].includes(side) || !/^[0-9a-f]{64}$/.test(hash)) {
    throw new Error('Invalid closing packet reference');
  }
  return `v1/${brokerageId}/${dealId}/${side}/${hash}.json`;
}
export function base64Bytes(content) {
  return content.length * 3 / 4 - (content.endsWith('==') ? 2 : content.endsWith('=') ? 1 : 0);
}
export async function sha256Hex(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))).map(n=>n.toString(16).padStart(2,'0')).join('');
}
export function closingPacketMetadata(payload, path) {
  return {
    from: payload.from, reply_to: payload.reply_to, to: payload.to,
    subject: payload.subject, text: payload.text,
    attachments: payload.attachments.map(a => ({filename:a.filename})),
    rv217_packet: {version:1,path},
  };
}
async function downloadVerified(bucket, path, hash) {
  const result = await bucket.download(path);
  if (result.error || !result.data || result.data.size > MAX_PACKET_BYTES) throw new Error('Reviewed closing packet unavailable');
  const bytes = await result.data.arrayBuffer();
  if (await sha256Hex(bytes) !== hash) throw new Error('Reviewed closing packet integrity check failed');
  return bytes;
}
export async function storeClosingPacket(db, path, hash, bytes) {
  if (bytes.byteLength > MAX_PACKET_BYTES) throw new Error('Closing packet exceeds storage limit; email was not sent');
  const bucket = db.storage.from(CLOSING_PACKET_BUCKET);
  const result = await bucket.upload(path, bytes, {contentType:'application/json',upsert:false});
  // A concurrent request or retry may already have stored this exact immutable blob.
  if (result.error) {
    try { await downloadVerified(bucket,path,hash); }
    catch { throw new Error('Closing packet storage unavailable; email was not sent'); }
  }
}
export async function readReviewedClosingPacket(db, log, brokerageId, dealId) {
  const metadata = log.payload;
  // Historical inline packets remain readable during rollout and retries.
  if (!metadata || !Object.hasOwn(metadata,'rv217_packet')) return metadata;
  const marker = metadata.rv217_packet;
  const path = closingPacketPath(brokerageId,dealId,log.side,log.payload_hash);
  if (log.request_key !== `closing/${dealId}/${log.side}/${log.payload_hash}` || marker?.version !== 1 || marker.path !== path) {
    throw new Error('Invalid reviewed closing packet reference');
  }
  const bytes = await downloadVerified(db.storage.from(CLOSING_PACKET_BUCKET),path,log.payload_hash);
  const packet = JSON.parse(new TextDecoder().decode(bytes));
  const summary = closingPacketMetadata(packet,path);
  for (const key of ['from','reply_to','subject','text']) {
    if (summary[key] !== metadata[key]) throw new Error('Reviewed closing packet metadata changed');
  }
  if (JSON.stringify(summary.to) !== JSON.stringify(metadata.to) ||
      !Array.isArray(metadata.attachments) ||
      JSON.stringify(summary.attachments.map(a=>a.filename)) !== JSON.stringify(metadata.attachments.map(a=>a.filename))) {
    throw new Error('Reviewed closing packet metadata changed');
  }
  return packet;
}

// All uploaded transaction files are visible; only actual supported file formats can be attached.
// System-generated closing copies are not supporting uploads and are already produced per recipient.
export function closingAttachmentKind(filename) {
  const ext=String(filename||'').toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  return ext==='pdf'?'pdf':ext==='png'?'png':ext==='jpg'||ext==='jpeg'?'jpeg':ext==='txt'?'text':null;
}
export function closingGeneratedRecord(path) {
  return /^rv-system\/[^/]+\/(?:closing\/|completion\/commission-)/i.test(String(path||''));
}
const ordinaryConveyancing=/^(Signed purchase and sale contract|Commission disclosure|Disclosure of services \/ representation|Signed subject removal \/ unconditional contract|Title search|Property Disclosure Statement \(PDS\)|Contract addendum \(if applicable\)|Subject extension or other addendum \(if applicable\)|Closing addendum \(if applicable\))(?:$| — additional )/i;
const confidentialName=/(?:commission[ _.-]*statement|commission[ _.-]*payable|internal|agent[ _.-]*(?:commission|payout|expense|gst)|office[ _.-]*fee|identity|fintrac|(?:^|[ _.-])(?:id|ids)(?:[ _.-]|$)|passport|driver.?s licence|bank[ _.-]*statement|tax[ _.-]*return)/i;
export function closingDocumentReview(doc,checks=[]) {
  const kind=closingAttachmentKind(doc.name);
  const generated=closingGeneratedRecord(doc.path);
  const privateRecord=confidentialName.test(doc.name)||checks.some(r=>confidentialName.test(String(r.label||'')));
  const approved=checks.some(r=>r.verified===true);
  const ordinary=approved&&checks.every(r=>ordinaryConveyancing.test(String(r.label||'')));
  return {kind,generated,privateRecord,approved,needsConfirmation:privateRecord||!ordinary};
}
export function validClosingAttachment(filename,bytes) {
  if(!bytes?.length)return false;
  const kind=closingAttachmentKind(filename);
  if(kind==='pdf')return new TextDecoder().decode(bytes.slice(0,5))==='%PDF-';
  if(kind==='png')return [137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n);
  if(kind==='jpeg')return bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
  if(kind==='text'&&bytes.length<=65536)try{return !new TextDecoder('utf-8',{fatal:true}).decode(bytes).includes('\u0000')}catch{return false}
  return false;
}
export function closingAttachmentFilename(name,used=[]) {
  const original=String(name||'attachment.pdf'),ext=original.match(/\.[a-z0-9]+$/i)?.[0]||'';
  const stem=(original.slice(0,original.length-ext.length).replace(/[^A-Za-z0-9._-]/g,'_').replace(/^\.+/,'')||'attachment').slice(0,160);
  let result=stem+ext,n=2;
  while(used.some(x=>x.toLowerCase()===result.toLowerCase())) result=stem+'_'+(n++)+ext;
  return result;
}
