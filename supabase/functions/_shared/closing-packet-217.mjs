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
