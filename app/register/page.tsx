import {createClient} from '@supabase/supabase-js';
import {selfServiceTestEnabled} from '../../lib/rv-self-service-191';
import Registration from './registration';
import MembershipRegistration from './membership-registration';
import {clerkMembershipPilotEnabled} from '../../lib/rv-clerk-production-183';
export const dynamic='force-dynamic';
export default async function RegisterPage({searchParams}:{searchParams:Promise<{plan?:string|string[];invited?:string|string[];profile?:string|string[];registration?:string|string[];interval?:string|string[];pilot?:string|string[];step?:string|string[];seats?:string|string[]}>}){
 if(!clerkMembershipPilotEnabled())return <Registration/>;
 const {plan,invited,profile,registration,interval,pilot,step,seats}=await searchParams;
 let selfService=false;
 if(selfServiceTestEnabled())try{const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;if(url&&key){const sb=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});const r=await sb.rpc('rv191_pilot_open');selfService=!r.error&&r.data===true;}}catch{/* fail closed */}
 const invitation=invited==='1';
 const invitationProfile=invitation&&typeof profile==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(profile)?profile:undefined;
 return <MembershipRegistration accountStep={step==='account'&&(plan==='agent'||plan==='brokerage')} initialSeats={typeof seats==='string'&&/^[1-9][0-9]{0,3}$/.test(seats)?Number(seats):10} selfService={selfService} pilotRegistration={pilot==='1'&&selfService&&!invitation&&registration!=='1'&&(plan==='agent'||plan==='brokerage')} interval={interval==='year'?'year':'month'} membershipPilot={clerkMembershipPilotEnabled()} invitation={invitation} invitationProfile={invitationProfile} registrationInvite={registration==='1'&&!invitation} plan={invitation?'agent':plan==='agent'||plan==='brokerage'?plan:null}/>;
}

