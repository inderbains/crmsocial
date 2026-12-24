export const PROVIDER = 'custom:clerk-realvolt';
export const REDIRECT_URI = 'ca.realvolt.mobile://auth/callback';
export const REALVOLT_URL = 'https://realvolt.ca';
export const SUPABASE_URL = 'https://ilrylxpsbjxeluiuleyk.supabase.co';
export const PLANS = ['agent','brokerage','invited'] as const;
export type Plan=typeof PLANS[number];
export type Membership={state:'active'; subject:string; plan:Plan; brokerage_id:string|null};
export function isActiveMembership(input:unknown):input is Membership {
  if(!input || typeof input!=='object')return false;
  const m=input as Record<string,unknown>;
  return m.state==='active' && typeof m.subject==='string' && /^user_[A-Za-z0-9]+$/.test(m.subject) &&
    PLANS.some(p=>p===m.plan) &&
    (m.plan==='agent' ? m.brokerage_id===null : typeof m.brokerage_id==='string' && /^[0-9a-f-]{36}$/i.test(m.brokerage_id));
}
export function authorizationCode(raw:string):string|null {
  try {
    const url=new URL(raw);
    const expected=new URL(REDIRECT_URI);
    if(url.protocol!==expected.protocol||url.host!==expected.host||url.pathname!==expected.pathname||
      url.username||url.password||url.hash||url.searchParams.has('error')||
      url.searchParams.has('error_description')||url.searchParams.has('access_token')||
      url.searchParams.has('refresh_token'))return null;
    const codes=url.searchParams.getAll('code');
    return codes.length===1 && codes[0].length>0 && codes[0].length<=2048 ? codes[0]:null;
  }catch{return null;}
}
export function isSecureAuthorizationUrl(raw:string):boolean{
  try{
    const u=new URL(raw);
    return u.origin===SUPABASE_URL && u.pathname==='/auth/v1/authorize' &&
      !u.username && !u.password && u.searchParams.get('provider')===PROVIDER &&
      u.searchParams.get('redirect_to')===REDIRECT_URI &&
      u.searchParams.get('code_challenge_method')?.toLowerCase()==='s256' &&
      !!u.searchParams.get('code_challenge');
  }catch{return false;}
}
