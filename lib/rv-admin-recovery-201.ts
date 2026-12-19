export const ADMIN_RECOVERY_ORIGIN = 'https://realvolt.ca';
export const ADMIN_RECOVERY_PATH = '/admin/reset-password/';
export const ADMIN_RECOVERY_URL = ADMIN_RECOVERY_ORIGIN + ADMIN_RECOVERY_PATH;

export type RecoveryFragment = {kind:'empty'} | {kind:'invalid'} | {kind:'recovery';access_token:string;refresh_token:string};

/** Only Supabase's recovery callback is accepted; ordinary sign-in and invitations are rejected. */
export function readRecoveryFragment(hash:string):RecoveryFragment {
 if(!hash || hash==='#')return {kind:'empty'};
 const p=new URLSearchParams(hash.startsWith('#')?hash.slice(1):hash);
 if(p.has('error')||p.has('error_code')||p.has('error_description')||p.getAll('type').length!==1||p.get('type')!=='recovery')return {kind:'invalid'};
 const access=p.get('access_token'),refresh=p.get('refresh_token');
 if(p.getAll('access_token').length!==1||p.getAll('refresh_token').length!==1||!access||!refresh||access.length>16000||refresh.length>2048||/\s/.test(access+refresh))return {kind:'invalid'};
 return {kind:'recovery',access_token:access,refresh_token:refresh};
}

export function recoveryPasswordError(password:string,confirmation:string):string|null {
 if(password.length<12)return 'Choose a password with at least 12 characters.';
 if(new TextEncoder().encode(password).length>72)return 'Choose a password with no more than 72 UTF-8 bytes.';
 if(password!==confirmation)return 'The passwords do not match.';
 return null;
}
