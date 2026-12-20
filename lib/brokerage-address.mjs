// Generate a human-readable candidate, never infer availability.
// The database's unique address claim is authoritative.
export function brokerageAddressCandidates(name,id){
 const slug=String(name||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,48);
 const suffix=String(id).replace(/[^a-f0-9]/gi,'').slice(0,12).toLowerCase();
 const base=slug.length>=3?slug:'brokerage';
 return [...new Set([base,base.slice(0,35)+'-'+suffix])];
}
