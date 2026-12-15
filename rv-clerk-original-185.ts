/** Test-data-only bridge to the original Supabase-authenticated workspace.
 * Not a general production SSO mechanism: Clerk and Supabase sessions are independent.
 */
import {createPublicKey,verify} from 'node:crypto';
export const ORIGIN='https://realvolt.ca';
export const ISSUER='https://clerk.realvolt.ca';
export const DB='https://ilrylxpsbjxeluiuleyk.supabase.co';
export const UID='efedc0c6-e6f3-4ff2-aadc-eb16b194edd4';
export const SUBJECT='user_3NTpWvtWrlJOshHY0DpPqsSGal7';
export const EMAIL='real2volt@gmail.com';
export type BridgeConfig={key:string;service:string};
export function bridgeConfig(env:Record<string,string|undefined>):BridgeConfig|null {
 if(env.RV_CLERK_ORIGINAL_WORKSPACE_TEST!=='true'||env.RV_CLERK_EXISTING_TEST_DB_ENABLED!=='true'||env.RV_CLERK_PRODUCTION_VERIFY!=='true'||!env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith('pk_live_')||!env.CLERK_SECRET_KEY?.startsWith('sk_live_')||env.NEXT_PUBLIC_BASE_PATH) return null;
 if(['NEXT_PUBLIC_RV_CLERK_MAIN_LOGIN_PILOT','RV_CLERK_PILOT_ENABLED','RV_CLERK_WORKSPACE_BRIDGE_ENABLED','RV_CLERK_WORKSPACE_PREVIEW_ENABLED','RV_CLERK_LINK_PROBE_ENABLED'].some(k=>env[k]==='true'))return null;
 const key=env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,service=env.SUPABASE_SERVICE_ROLE_KEY;
 if(env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,'')!==DB||!key||!service||key===service)return null;
 return {key,service};
}
export class BridgeError extends Error {constructor(public code:string,public status=403){super(code);}}
const reject=(code:string,status=403):never=>{throw new BridgeError(code,status);};
export async function verifyPilotToken(bearer:string|null,transport:typeof fetch=fetch,now=Math.floor(Date.now()/1000)):Promise<{sid:string;bearer:string}> {
 if(!bearer||bearer.length>16384||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(bearer))throw new BridgeError('TOKEN_REQUIRED',401);
 const [h,p,s]=bearer.slice(7).split('.');
 let header:any,claims:any;
 try{header=JSON.parse(Buffer.from(h,'base64url').toString('utf8'));claims=JSON.parse(Buffer.from(p,'base64url').toString('utf8'));}catch{reject('TOKEN_PARSE_FAILED',401);}
 if(!header||!claims||header.alg!=='RS256'||header.typ!=='JWT'||typeof header.kid!=='string')reject('TOKEN_HEADER_INVALID',401);
 try{
  const response=await transport(`${ISSUER}/.well-known/jwks.json`,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)});
  if(!response.ok)reject('JWKS_UNAVAILABLE',503);
  const body=await response.json();
  const keys=Array.isArray(body?.keys)?body.keys:[];
  const matches=keys.filter((k:any)=>k?.kid===header.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256')&&(!k.use||k.use==='sig'));
  if(matches.length!==1)reject('SIGNING_KEY_NOT_FOUND',401);
  const key=createPublicKey({key:matches[0],format:'jwk'});
  if(!verify('RSA-SHA256',Buffer.from(`${h}.${p}`),key,Buffer.from(s,'base64url')))reject('SIGNATURE_INVALID',401);
 }catch(e){if(e instanceof BridgeError)throw e;reject('JWKS_UNAVAILABLE',503);}
 if(claims.iss!==ISSUER||claims.azp!==ORIGIN||claims.sub!==SUBJECT||claims.role!=='authenticated'||typeof claims.sid!=='string'||!/^sess_[A-Za-z0-9]+$/.test(claims.sid)||'act' in claims||(claims.sts&&claims.sts!=='active'))reject('TEST_ACCOUNT_ONLY',403);
 if(![claims.exp,claims.nbf,claims.iat].every(Number.isSafeInteger)||claims.exp<=now||claims.nbf>now+5||claims.iat>now+5||claims.iat<now-90||claims.exp<=claims.iat||claims.exp-claims.iat>300)reject('FRESH_TOKEN_REQUIRED',401);
 // A new interactive first factor is required. Missing fva fails closed.
 if(!Array.isArray(claims.fva)||!Number.isSafeInteger(claims.fva[0])||claims.fva[0]<0||claims.fva[0]>2)reject('SIGN_OUT_AND_SIGN_IN_AGAIN',401);
 return {sid:claims.sid,bearer};
}
export type IssuedSession={access_token:string;refresh_token:string;uid:string};
export type BridgeDependencies={
 resolve:(bearer:string)=>Promise<string|null>;
 eligible:()=>Promise<boolean>;
 accountEligible:()=>Promise<boolean>;
 claim:(sid:string)=>Promise<boolean>;
 issue:()=>Promise<IssuedSession>;
 revoke:()=>Promise<void>;
};
/** The signed token and a separate Supabase token verification are both required.
 * An atomic DB claim permits a maximum of one exchange per Clerk session.
 */
export async function exchangePilot(proof:{sid:string;bearer:string},d:BridgeDependencies):Promise<IssuedSession>{
 if(await d.resolve(proof.bearer)!==UID)reject('PRODUCTION_LINK_NOT_RESOLVED');
 if(!await d.eligible()||!await d.accountEligible())reject('ACCOUNT_NOT_ELIGIBLE');
 if(!await d.claim(proof.sid))reject('SESSION_ALREADY_USED_SIGN_OUT_FIRST',409);
 let issued:IssuedSession|undefined;
 try{
  issued=await d.issue();
  if(issued.uid!==UID||!issued.access_token||!issued.refresh_token)reject('SESSION_USER_MISMATCH',503);
  if(!await d.eligible()||!await d.accountEligible())reject('ACCOUNT_NO_LONGER_ELIGIBLE');
  return issued;
 }catch(e){try{await d.revoke();}catch{/* no credentials released */}throw e;}
}
