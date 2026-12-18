export type PlanCode='agent'|'brokerage';
export type BillingInterval='month'|'year';
export type SubscriptionOffer={code:PlanCode;name:string;monthly_cents:number;annual_cents:number;annual_free_months:number;trial_days:number;enabled?:boolean};
export function annualPrice(monthlyCents:number,freeMonths:number):number {
 if(!Number.isSafeInteger(monthlyCents)||monthlyCents<50||monthlyCents>10000000||!Number.isInteger(freeMonths)||freeMonths<0||freeMonths>6)throw Error('Invalid offer');
 return monthlyCents*(12-freeMonths);
}
export function money(cents:number):string{return new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD'}).format(cents/100);}
export function validOffer(v:unknown):v is SubscriptionOffer{
 if(!v||typeof v!=='object')return false;
 const x=v as SubscriptionOffer;
 if(!['agent','brokerage'].includes(x.code)||typeof x.name!=='string'||!x.name.trim()||!Number.isInteger(x.trial_days)||x.trial_days<0||x.trial_days>90)return false;
 try{return x.annual_cents===annualPrice(x.monthly_cents,x.annual_free_months)}catch{return false}
}
