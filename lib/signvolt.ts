export const fieldKinds=['signature','initials','date','name','email','text','checkbox','strike','note'] as const;
export type FieldKind=typeof fieldKinds[number];
export type SignField={id:string;kind:FieldKind;page:number;x:number;y:number;w:number;h:number;recipient_id:string|null;required:boolean;text?:string;direction?:'horizontal'|'down'|'up'};
export type SignRecipient={id:string;name:string;email:string;order:number;status?:string;signed_at?:string|null;internal_role?:'realtor'|'broker';internal_user_id?:string};
export type SignEnvelope={id:string;user_id:string;brokerage_id:string|null;title:string;message:string;status:string;revision:number;sequential:boolean;expires_at:string;source_path:string;prepared_path:string|null;final_path:string|null;certificate_path:string|null;source_sha256:string|null;final_sha256:string|null;document_number?:string|null;fields:SignField[];draft_recipients:SignRecipient[];documents:{name:string;pages:number}[];created_at:string;sent_at:string|null;completed_at:string|null;deal_id:string|null;void_reason:string|null};
export const fieldLabels:Record<FieldKind,string>={signature:'Signature',initials:'Initials',date:'Date signed',name:'Full name',email:'Email',text:'Text field',checkbox:'Checkbox',strike:'Cross-out line',note:'Text note'};
export const signerColors=['#267bb0','#a35d19','#8556ab','#23735e','#be4862'];
export function newSignField(kind:FieldKind,page:number,x:number,y:number,recipient:string|null,pageRatio=11/8.5):SignField{const w=kind==='checkbox'?.035:kind==='initials'?.045:kind==='strike'?.28:.22,h=kind==='checkbox'?.026:kind==='signature'?.045:kind==='initials'?w/pageRatio:kind==='strike'?.024:.034;return {id:crypto.randomUUID(),kind,page,x:Math.min(Math.max(0,x),1-w),y:Math.min(Math.max(0,kind==='strike'?y-h/2:y),1-h),w,h,recipient_id:['strike','note'].includes(kind)?null:recipient,required:!['strike','note'].includes(kind),text:kind==='note'?'New text':'',direction:'horizontal'}}
export function boundField(f:SignField):SignField{const w=Math.min(1,Math.max(.015,f.w)),h=Math.min(1,Math.max(.01,f.h));return {...f,w,h,x:Math.min(1-w,Math.max(0,f.x)),y:Math.min(1-h,Math.max(0,f.y))}}
export function effectiveEnvelopeStatus(e:{status:string;expires_at:string},now=Date.now()){return e.status==='Sent'&&Date.parse(e.expires_at)<=now?'Expired':e.status}

// Resize initials in physical page coordinates, not normalized percentages.
export function resizeSignField(f:SignField,w:number,h:number,pageRatio:number):SignField{if(f.kind!=='initials')return {...f,w:Math.min(1-f.x,Math.max(.005,w)),h:Math.min(1-f.y,Math.max(.005,h))};const side=Math.min(1-f.x,(1-f.y)*pageRatio,Math.max(.005,.005*pageRatio,w));return {...f,w:side,h:side/pageRatio}}

