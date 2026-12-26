export const defaultSteps=[
 {enabled:true,day:0,subject:"Thank you for visiting {{property}}",body:"It was a pleasure welcoming you to the open house. Thank you for taking the time to explore the home. Please feel free to ask me any questions about the property."},
 {enabled:true,day:1,subject:"What did you think of {{property}}?",body:"I wanted to follow up on your visit to {{property}}. Are you interested in this home? If you have questions, would like more information or would like to arrange a private showing, I would be happy to help."},
 {enabled:true,day:3,subject:"A helpful guide for your home search",body:"Whether you are buying your first home or planning your next move, I hope this guide makes the process easier. It covers preparing your finances, property searches, offers and completion. Please reach out if you would like to discuss your next steps."},
 {enabled:true,day:7,subject:"Can I help you find the right home?",body:"If {{property}} wasn't quite the right fit, I would be happy to help you find similar homes. Let me know your preferred neighbourhoods, budget and must-haves, and I can tailor a search to your needs."},
 {enabled:true,day:14,subject:"Here whenever you are ready",body:"I wanted to check in one last time after your visit to {{property}}. If now is not the right time, no problem at all. If you have questions or would like to discuss your home-buying plans, I would be happy to arrange a no-pressure conversation."}
];
export const stepTitles=["Thank you & MLS sheet","Interest in the property","Buyer's guide","Similar properties","Final check-in"];
const validText=(v,max)=>typeof v==="string"&&v.trim().length>0&&v.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
export function validateCampaignSteps(value){
 if(!Array.isArray(value)||value.length!==5)throw new Error("Five campaign steps are required.");
 let last=-1;
 return value.map((s,i)=>{
  if(typeof s?.enabled!=="boolean"||!Number.isInteger(s.day)||s.day<0||s.day>60||s.day<=last||(i===0&&(s.day!==0||!s.enabled))||(i>0&&s.day<1)||!validText(s.subject,180)||/[\r\n]/.test(s.subject)||!validText(s.body,2500))throw new Error("Use five steps with increasing days (0 to 60), valid subjects and message text; step one is required.");
  last=s.day;return {enabled:s.enabled,day:s.day,subject:s.subject.trim(),body:s.body.trim()};
 });
}
export function renderCampaignText(step,event,visitor){
 const first=String(visitor.visitor_name||"").trim().split(/\s+/)[0]||"there";
 const replace=t=>String(t).replace(/\{\{(property|first_name|agent_name|brokerage)\}\}/g,(_,key)=>({property:event.address||"the open house",first_name:first,agent_name:event.agent_name||"Your agent",brokerage:event.brokerage_name||""})[key]);
 return {subject:replace(step.subject).replace(/[\r\n\u0000-\u001f]/g," ").slice(0,250),text:"Hi "+first+",\n\n"+replace(step.body),first};
}
export function nextCampaignStep(steps,current,startedAt,now=Date.now()){
 const offset=steps.findIndex((s,i)=>i>=current&&s.enabled);
 if(offset<0)return null;
 // Never send multiple overdue messages together. Intervals are measured from check-in,
 // but after a delay the next send must be at least a day after the previous submission.
 return {next_step:offset+1,due_at:new Date(Math.max(new Date(startedAt).getTime()+steps[offset].day*86400000,now+86400000)).toISOString()};
}
