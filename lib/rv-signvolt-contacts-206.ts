export type SavedSigner = { name: string; email: string };
export function normalizeSigner(name: string, email: string): SavedSigner {
  const signer = {name: name.trim(), email: email.trim().toLowerCase()};
  if (!signer.name || signer.name.length > 150) throw new Error('Enter the signer’s full name (up to 150 characters).');
  if (signer.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(signer.email)) throw new Error('Enter a valid email address.');
  return signer;
}

// Only suggest a contact when a nonblank name has actually been entered.
// The caller supplies contacts from the authenticated profile, never the brokerage.
export function findSavedSigners(contacts:readonly SavedSigner[], name:string, existingEmails:readonly string[]=[]):SavedSigner[] {
  const clean=(v:string)=>v.normalize('NFD').replace(/\p{Diacritic}/gu,'').trim().toLowerCase().replace(/\s+/g,' ');
  const query=clean(name);
  if(!query)return [];
  const tokens=query.split(' ');
  const excluded=new Set(existingEmails.map(e=>e.trim().toLowerCase()));
  return contacts.filter(c=>!excluded.has(c.email.trim().toLowerCase())&&tokens.every(token=>clean(c.name).includes(token)))
    .sort((a,b)=>Number(clean(b.name).startsWith(query))-Number(clean(a.name).startsWith(query)))
    .slice(0,6);
}
