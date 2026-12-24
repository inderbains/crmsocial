import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';

// Keychain payloads can be limited to ~2KB. Keep each UTF-8 chunk below this
// limit and publish a new manifest last, so interrupted writes fail closed.
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
type Manifest = { version: string; count: number };
function parseManifest(value: string | null): Manifest | null {
  if (!value) return null;
  try {
    const m = JSON.parse(value);
    return /^[a-f0-9]{32}$/.test(m.version) &&
      Number.isInteger(m.count) && m.count > 0 && m.count <= 128 ? m : null;
  } catch { return null; }
}
const manifestKey = (key: string) => key + '.manifest';
const chunkKey = (key: string, version: string, i: number) => key + '.' + version + '.' + i;
async function cleanup(key: string, manifest: Manifest | null) {
  if (!manifest) return;
  await Promise.allSettled(Array.from({length:manifest.count}, (_,i) =>
    SecureStore.deleteItemAsync(chunkKey(key, manifest.version, i), options)));
}
export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    const manifest = parseManifest(await SecureStore.getItemAsync(manifestKey(key), options));
    if (!manifest) return null;
    const chunks = await Promise.all(Array.from({length:manifest.count}, (_,i) =>
      SecureStore.getItemAsync(chunkKey(key, manifest.version, i), options)));
    return chunks.every((v): v is string => v !== null) ? chunks.join('') : null;
  },
  async setItem(key: string, value: string): Promise<void> {
    const old = parseManifest(await SecureStore.getItemAsync(manifestKey(key), options));
    const version = Crypto.randomUUID().replace(/-/g,'').toLowerCase();
    const chars = Array.from(value);
    const chunks: string[] = [];
    for(let i=0; i<chars.length; i+=400) chunks.push(chars.slice(i,i+400).join(''));
    if (!chunks.length) chunks.push('');
    if(chunks.length>128) throw new Error('Session exceeds device storage limit.');
    const next = { version, count: chunks.length };
    try {
      for(let i=0;i<chunks.length;i++) await SecureStore.setItemAsync(chunkKey(key,version,i),chunks[i],options);
      await SecureStore.setItemAsync(manifestKey(key),JSON.stringify(next),options);
    } catch(error) { await cleanup(key,next); throw error; }
    await cleanup(key,old);
  },
  async removeItem(key: string): Promise<void> {
    const old = parseManifest(await SecureStore.getItemAsync(manifestKey(key), options));
    await SecureStore.deleteItemAsync(manifestKey(key), options);
    await cleanup(key,old);
  },
};
