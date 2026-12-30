// Rollout cutoff: existing accounts can reopen setup from the footer without
// being interrupted; newly registered accounts are prompted until completion.
export const ONBOARDING_POPUP_FROM = '2026-12-30T02:30:00Z';
export const REMINDER_DELAY_MS = 24 * 60 * 60 * 1000;
export type Progress = {
 reviewed_branding:boolean; reviewed_invites:boolean; dismissed:boolean;
 remind_after:string|null; completed_at:string|null;
};
export const initialProgress:Progress = {
 reviewed_branding:false,reviewed_invites:false,dismissed:false,
 remind_after:null,completed_at:null
};
export function setupComplete(progress:Progress,steps:{done:boolean}[]){
 return Boolean(progress.completed_at)||(steps.length>0&&steps.every(step=>step.done));
}
export function reminderTime(now=Date.now()){
 return new Date(now+REMINDER_DELAY_MS).toISOString();
}
export function shouldPrompt({progress,createdAt,complete,loaded,manual,closed,now=Date.now()}:{
 progress:Progress;createdAt:string;complete:boolean;loaded:boolean;manual:boolean;closed:boolean;now?:number
}){
 if(!loaded||complete||progress.completed_at)return false;
 if(manual)return true;
 if(closed||progress.dismissed||!(Date.parse(createdAt)>=Date.parse(ONBOARDING_POPUP_FROM)))return false;
 return !progress.remind_after||Date.parse(progress.remind_after)<=now;
}
