export type Grant={expires_on:string|null};
export type Access={individual:Grant|null;brokerage:Grant|null;today:string};
export type Payment='unknown'|'failed'|'paid';
export function shiftDate(date:string,days:number,business=false){
 const d=new Date(date+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==date)throw new Error('Invalid date');
 let remaining=Math.abs(days);while(remaining){d.setUTCDate(d.getUTCDate()+Math.sign(days));if(!business||![0,6].includes(d.getUTCDay()))remaining--;}
 return d.toISOString().slice(0,10);
}
export function evaluate(access:Access,banned:boolean,payment:Payment,failedOn:string){
 const grants=[access.individual,access.brokerage].filter((g):g is Grant=>g!==null);
 const permanent=grants.some(g=>g.expires_on===null);
 const expiry=grants.map(g=>g.expires_on).filter((d):d is string=>d!==null).sort().pop()||null;
 const free=permanent||!!(expiry&&expiry>access.today);
 const reminders=!permanent&&expiry?[15,7,1].map(n=>shiftDate(expiry,-n)):[];
 const failure=payment==='failed'&&failedOn&&failedOn<=access.today?failedOn:null;
 // For an expired grant, do not start a grace period before the grant expired.
 const start=payment==='paid'||free?null:failure&&expiry?(failure>expiry?failure:expiry):failure||(!permanent&&expiry&&expiry<=access.today?expiry:null);
 const deadline=start?shiftDate(start,5,true):null;
 const decision=banned?'Manual sign-in ban — never auto-restore':free?'Complimentary access active':payment==='paid'?'Payment cleared — eligible for billing restoration only':deadline?(access.today>=deadline?'Billing suspension candidate':'Payment grace period'):'Billing status unverified — review required';
 return {permanent,expiry,free,reminders,start,deadline,decision};
}
