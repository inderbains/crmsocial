export const numeric=x=>typeof x==='string'&&/^\d{1,30}$/.test(x);
export const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const day=86400000;
function dateMs(s){
 if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))throw Error('Select valid campaign dates.');
 const n=Date.parse(s+'T00:00:00Z');if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==s)throw Error('Select valid campaign dates.');return n;
}
// Convert midnight in the advertiser account timezone, including DST.
function midnight(date,tz){
 const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 let utc=date;
 for(let i=0;i<3;i++){const p=Object.fromEntries(fmt.formatToParts(new Date(utc)).map(x=>[x.type,x.value]));const observed=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);utc+=date-observed;}
 const p=Object.fromEntries(fmt.formatToParts(new Date(utc)).map(x=>[x.type,x.value]));
 if(Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second)!==date)throw Error('The selected account timezone does not support that start or end date.');
 return utc;
}
export function schedule(plan,account,now=Date.now()){
 if(account.currency!=='CAD'||Number(account.account_status)!==1||!account.timezone_name)throw Error('Select an active CAD advertising account.');
 const start=dateMs(plan.planned_start),end=dateMs(plan.planned_end),days=(end-start)/day+1;
 const perDay=Number(plan.daily_budget)*100, cents=Math.round(perDay);
 if(!Number.isFinite(perDay)||Math.abs(perDay-cents)>0.00001||cents<500||days<1||days>30||cents*days>50000)throw Error('Pilot budget: at least CAD $5/day, 1–30 days, maximum CAD $500 total.');
 const from=midnight(start,account.timezone_name),to=midnight(end+day,account.timezone_name);
 if(from<now+600000)throw Error('Select a future start date in your ad account timezone.');
 return {start_time:new Date(from).toISOString(),end_time:new Date(to).toISOString(),lifetime_budget:cents*days,currency:'CAD',timezone:account.timezone_name,days};
}
export function validatePlan(plan){
 if(!plan||plan.special_ad_category!=='HOUSING'||!['website_visits','instant_leads'].includes(plan.campaign_goal))throw Error('Select a Canadian housing campaign objective.');
 for(const [k,max] of [['campaign_name',120],['headline',255],['description',4000]])if(typeof plan[k]!=='string'||!plan[k].trim()||plan[k].length>max)throw Error('Add a valid campaign name, headline and primary text.');
 if(!Array.isArray(plan.placements)||!plan.placements.length||plan.placements.some(p=>!['Facebook','Instagram'].includes(p))||new Set(plan.placements).size!==plan.placements.length)throw Error('Select Facebook and/or Instagram.');
 if(!['LEARN_MORE','CONTACT_US','BOOK_NOW','SIGN_UP'].includes(plan.call_to_action))throw Error('Select a valid call to action.');
 if(typeof plan.destination_url!=='string'||plan.destination_url.length>1500)throw Error('Add a valid HTTPS landing page.');
 let url;try{url=new URL(plan.destination_url)}catch{throw Error('Add a valid HTTPS landing page.')}
 if(url.protocol!=='https:'||url.username||url.password)throw Error('Add a valid HTTPS landing page.');
 const s=plan.rv258_settings||{};
 if(s.country!=='CA'||!['canada','city'].includes(s.audience))throw Error('Choose a Canadian housing audience.');
 if(s.audience==='city'&&(!numeric(s.city_key)||typeof s.city_query!=='string'||s.city_query.trim().length<2||s.city_query.length>80))throw Error('Choose a verified Canadian city.');
 if(plan.campaign_goal==='instant_leads'&&!numeric(s.form_id))throw Error('Choose an existing authorized Meta lead form.');
 return s;
}
export function targeting(plan,settings,city){
 if(settings.audience==='city'&&(!city||String(city.key)!==settings.city_key||city.country_code!=='CA'||city.type!=='city'))throw Error('Meta could not verify the Canadian city. Select it again.');
 return {geo_locations:settings.audience==='canada'?{countries:['CA']}:{cities:[{key:settings.city_key,radius:30,distance_unit:'kilometer'}]},publisher_platforms:plan.placements.map(p=>p.toLowerCase()),targeting_automation:{advantage_audience:0}};
}
export function imageBytes(value){
 if(typeof value!=='string'||value.length>4000000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))throw Error('Generate a valid JPEG creative under 3 MB.');
 const base64=value.slice(23);const bytes=Uint8Array.from(atob(base64),x=>x.charCodeAt(0));
 if(bytes.length<20||bytes.length>3000000||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes.at(-2)!==255||bytes.at(-1)!==217)throw Error('Invalid JPEG creative.');
 return {bytes,base64};
}
