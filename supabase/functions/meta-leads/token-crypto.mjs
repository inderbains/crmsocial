// AES-256-GCM. Versioned envelope; unique random IV, context-bound authentication.
const enc=new TextEncoder();
const b64=bytes=>btoa(String.fromCharCode(...bytes));
const unb64=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
export async function readKey(value){
 const bytes=unb64(value);
 if(bytes.length!==32)throw Error('Expected 32-byte Meta key');
 return crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt']);
}
export async function sealToken(key,token,context){
 if(!token||!context)throw Error('Missing token/context');
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(context)},key,enc.encode(token));
 return `rv161.${b64(iv)}.${b64(new Uint8Array(ciphertext))}`;
}
export async function openToken(key,envelope,context){
 const [version,iv,ct,...extra]=envelope.split('.');
 if(version!=='rv161'||!iv||!ct||extra.length||unb64(iv).length!==12)throw Error('Invalid token envelope');
 const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv),additionalData:enc.encode(context)},key,unb64(ct));
 return new TextDecoder().decode(clear);
}
