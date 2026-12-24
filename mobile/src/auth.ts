import 'react-native-url-polyfill/auto';
import {createClient,processLock,type SupabaseClient,type Session} from '@supabase/supabase-js';
import {Platform} from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Crypto from 'expo-crypto';
import {secureStorage} from './storage';
import {authorizationCode,isActiveMembership,isSecureAuthorizationUrl,PROVIDER,REDIRECT_URI,SUPABASE_URL,type Membership} from './policy';

const key=process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const enabled=process.env.EXPO_PUBLIC_REALVOLT_MOBILE_AUTH_ENABLED==='true';
export const authAvailable=enabled && Platform.OS!=='web' &&
  typeof key==='string' && key.startsWith('sb_publishable_');
let client:SupabaseClient|null=null;

function ensurePkceCrypto(){
  // GoTrue checks crypto.getRandomValues and crypto.subtle.digest for S256.
  // Supply the required primitives via Expo native crypto if Hermes lacks them.
  const runtime=globalThis as unknown as {crypto?:{getRandomValues?:unknown;subtle?:{digest?:unknown}}};
  if(!runtime.crypto)runtime.crypto={};
  if(typeof runtime.crypto.getRandomValues!=='function')runtime.crypto.getRandomValues=Crypto.getRandomValues;
  if(!runtime.crypto.subtle)runtime.crypto.subtle={};
  if(typeof runtime.crypto.subtle.digest!=='function'){
    runtime.crypto.subtle.digest=async(algorithm: string|{name:string},data:BufferSource)=>{
      if((typeof algorithm==='string'?algorithm:algorithm.name)!=='SHA-256')throw new Error('Unsupported digest.');
      const bytes=data instanceof ArrayBuffer?new Uint8Array(data):new Uint8Array(data.buffer,data.byteOffset,data.byteLength);
      return Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256,bytes);
    };
  }
}
export function getClient():SupabaseClient {
  if(!authAvailable||!key)throw new Error('Mobile authentication is not configured.');
  if(!client){
    ensurePkceCrypto();
    client=createClient(SUPABASE_URL,key,{auth:{
      storage:secureStorage,storageKey:'realvolt-mobile-v1',flowType:'pkce',
      autoRefreshToken:true,persistSession:true,detectSessionInUrl:false,lock:processLock,
    }});
  }
  return client;
}
export async function verifyMembership(db:SupabaseClient,session:Session):Promise<{userId:string;membership:Membership}> {
  const verified=await db.auth.getUser();
  const user=verified.data.user;
  if(verified.error||!user||user.id!==session.user.id||!user.email_confirmed_at)throw new Error('Account verification required.');
  const status=await db.rpc('rv_clerk_membership_status_186');
  if(status.error||!isActiveMembership(status.data))throw new Error('An active RealVolt membership is required. Open RealVolt.ca to complete registration or contact support.');
  const membership=status.data;
  const identity=user.identities?.find(i=>i.provider===PROVIDER &&
    (i.identity_data?.sub===membership.subject||i.id===membership.subject));
  if(!identity)throw new Error('Account identity did not match.');
  return {userId:user.id,membership};
}
export async function signIn():Promise<Session|null>{
  const db=getClient();
  const result=await db.auth.signInWithOAuth({
    provider:PROVIDER,options:{redirectTo:REDIRECT_URI,skipBrowserRedirect:true,scopes:'openid profile email'},
  });
  if(result.error||!result.data.url||!isSecureAuthorizationUrl(result.data.url))throw new Error('Secure sign-in is unavailable.');
  const browser=await WebBrowser.openAuthSessionAsync(result.data.url,REDIRECT_URI);
  if(browser.type!=='success')return null;
  const code=authorizationCode(browser.url);
  if(!code)throw new Error('Sign-in callback could not be verified.');
  const exchanged=await db.auth.exchangeCodeForSession(code);
  if(exchanged.error||!exchanged.data.session)throw new Error('Sign-in could not be completed.');
  return exchanged.data.session;
}
