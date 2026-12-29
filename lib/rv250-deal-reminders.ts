export type DealReminder={deal_id:string;address:string;milestone:string;due_on:string|null;missing_count:number};
export function reminderKey(dealId:string,date:string,milestone:string){return [dealId,date,milestone].join('|')}
export function partitionDealReminders(rows:DealReminder[],today:string){
 const horizon=new Date(today+'T12:00:00Z');horizon.setUTCDate(horizon.getUTCDate()+7);
 const end=horizon.toISOString().slice(0,10);
 const unique=Array.from(new Map(rows.map(x=>[x.deal_id+'|'+x.milestone,x])).values());
 const originalKeys=new Set(unique.filter(x=>x.due_on).map(x=>reminderKey(x.deal_id,x.due_on!,x.milestone)));
 const dateSort=(a:DealReminder,b:DealReminder)=>(a.due_on||today).localeCompare(b.due_on||today);
 return {
  originalKeys,
  reminders:unique.filter(x=>!x.due_on||x.due_on<=end).sort(dateSort),
  upcoming:unique.filter(x=>x.due_on&&x.due_on>end).sort(dateSort)
 };
}
