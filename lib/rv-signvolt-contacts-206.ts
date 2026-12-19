export type SavedSigner = { name: string; email: string };
export function normalizeSigner(name: string, email: string): SavedSigner {
  const signer = {name: name.trim(), email: email.trim().toLowerCase()};
  if (!signer.name || signer.name.length > 150) throw new Error('Enter the signer’s full name (up to 150 characters).');
  if (signer.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(signer.email)) throw new Error('Enter a valid email address.');
  return signer;
}
