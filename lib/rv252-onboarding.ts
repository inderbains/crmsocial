// Persisted optional getting-started checklist; profile completion is separate.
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

// Only prompt after the profile check; completed setup is never reopened.
export function shouldShowGettingStarted({loaded,complete,manual,profileSettled,deferred}:{loaded:boolean;complete:boolean;manual:boolean;profileSettled:boolean;deferred:boolean}){
 return loaded&&!complete&&profileSettled&&(manual||!deferred);
}
