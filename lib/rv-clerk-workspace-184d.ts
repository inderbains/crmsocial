// Browser pilot transport restriction. Supabase's token verification, grants and RLS
// remain the authorization boundary. This is not a substitute for database tests.
const CRM = new Set(['crm_contacts','crm_tasks','crm_notes']);
const READ = new Set([...CRM,'agent_workspace_profiles','brokerage_members','brokerages','workspace_settings','brand_kits','social_drafts','property_pages','deal_files','deal_listing_status','rv_tx_summary','open_house_events','open_house_checkins','sign_envelopes']);
export function permitWorkspaceRequest(base: string, url: string, method: string, crmWrites: boolean): boolean {
  try {
    const expected = new URL(base), target = new URL(url);
    if(expected.protocol!=='https:' || target.origin!==expected.origin || target.username || target.password || target.hash) return false;
    const route = target.pathname;
    const verb = method.toUpperCase();
    if(route==='/rest/v1/rpc/rv_policy_user_uuid' || route==='/rest/v1/rpc/is_brokerage_admin') return verb==='POST';
    const match = /^\/rest\/v1\/([a-z_]+)$/.exec(route);
    if(!match || !READ.has(match[1]))return false;
    return verb==='GET' || verb==='HEAD' || (crmWrites && CRM.has(match[1]) && ['POST','PATCH','DELETE'].includes(verb));
  } catch {return false;}
}
export function workspaceFetch(base: string, crmWrites: boolean, isActive:()=>boolean, transport:typeof fetch=fetch): typeof fetch {
  return async (input,init)=>{
    if(!isActive())throw new Error('PILOT_SESSION_CLOSED');
    const url=typeof input==='string'?input:input instanceof URL?input.href:input.url;
    const method=init?.method??(input instanceof Request?input.method:'GET');
    if(!permitWorkspaceRequest(base,url,method,crmWrites))throw new Error('PILOT_ACTION_NOT_ENABLED');
    return transport(input,{...init,cache:'no-store',redirect:'error',signal:init?.signal??AbortSignal.timeout(12000)});
  };
}
