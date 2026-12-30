export type ProfileDetails={full_name:string;public_email:string;public_phone:string};
export const emptyDetails:ProfileDetails={full_name:'',public_email:'',public_phone:''};
export function profileComplete(profile:Partial<ProfileDetails>|null|undefined){
 return Boolean(profile?.full_name?.trim()&&(profile.public_email?.trim()||profile.public_phone?.trim()));
}
export function profilePromptVisible(loaded:boolean,complete:boolean,deferred:boolean){
 return loaded&&!complete&&!deferred;
}
// UI-only identity for the current Supabase login, never an authorization decision.
// Do not persist or expose the access token itself.
export function loginSessionId(token:string|undefined){
 try{
  const part=token?.split('.')[1];if(!part)return '';
  const normalized=part.replace(/-/g,'+').replace(/_/g,'/');
  const payload=JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length/4)*4,'=')));
  return typeof payload.session_id==='string'&&payload.session_id.length<=100?payload.session_id:'';
 }catch{return ''}
}
const promptKey=(userId:string,scope:'profile'|'setup')=>(scope==='profile'?'rv253:profile-prompt:':'rv255:setup-prompt:')+userId;
export function deferredThisLogin(storage:Pick<Storage,'getItem'>,userId:string,sessionId:string,scope:'profile'|'setup'='profile'){
 if(!sessionId)return false;
 try{return storage.getItem(promptKey(userId,scope))===sessionId}catch{return false}
}
export function deferThisLogin(storage:Pick<Storage,'setItem'>,userId:string,sessionId:string,scope:'profile'|'setup'='profile'){
 if(!sessionId)return;
 try{storage.setItem(promptKey(userId,scope),sessionId)}catch{/* component state still dismisses the dialog */}
}
