import type {SupabaseClient} from '@supabase/supabase-js';
import type {Plan} from './policy';
export type Contact={id:string;full_name:string;email:string;phone:string;contact_type:string;stage:string};
export type Task={id:string;title:string;due_date:string|null;completed:boolean;priority:string};
export type Workspace={name:string;plan:Plan;contacts:Contact[];tasks:Task[];contactCount:number;taskCount:number;demo:boolean};
export async function loadWorkspace(db:SupabaseClient,userId:string,plan:Plan):Promise<Workspace>{
  if(!userId)throw new Error('Verified user required.');
  const [profile,contacts,tasks]=await Promise.all([
    db.from('agent_workspace_profiles').select('full_name').eq('user_id',userId).maybeSingle(),
    db.from('crm_contacts').select('id,full_name,email,phone,contact_type,stage',{count:'exact'}).eq('user_id',userId).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(100),
    db.from('crm_tasks').select('id,title,due_date,completed,priority',{count:'exact'}).eq('user_id',userId).eq('completed',false).order('due_date',{ascending:true,nullsFirst:false}).order('id',{ascending:false}).limit(100),
  ]);
  if(profile.error||contacts.error||tasks.error)throw new Error('Workspace data unavailable. Please try again.');
  return {name:profile.data?.full_name||'RealVolt member',plan,contacts:contacts.data||[],tasks:tasks.data||[],
    contactCount:contacts.count??contacts.data?.length??0,taskCount:tasks.count??tasks.data?.length??0,demo:false};
}
export const sampleWorkspace:Workspace={
  name:'Alex Morgan',plan:'invited',demo:true,contactCount:8,taskCount:3,
  contacts:[
    {id:'sample-1',full_name:'Jordan Taylor',email:'',phone:'',contact_type:'Buyer',stage:'New'},
    {id:'sample-2',full_name:'Sam Rivera',email:'',phone:'',contact_type:'Seller',stage:'Contacted'},
    {id:'sample-3',full_name:'Casey Lee',email:'',phone:'',contact_type:'Buyer',stage:'Qualified'},
    {id:'sample-4',full_name:'Jamie Brooks',email:'',phone:'',contact_type:'Buyer',stage:'Active'},
    {id:'sample-5',full_name:'Morgan Ellis',email:'',phone:'',contact_type:'Seller',stage:'Active'},
    {id:'sample-6',full_name:'Drew Carter',email:'',phone:'',contact_type:'Buyer',stage:'Under contract'},
    {id:'sample-7',full_name:'Riley Young',email:'',phone:'',contact_type:'Seller',stage:'Closed'},
    {id:'sample-8',full_name:'Cameron Reid',email:'',phone:'',contact_type:'Buyer',stage:'New'},
  ],tasks:[
    {id:'sample-t1',title:'Follow up with Jordan',due_date:null,completed:false,priority:'High'},
    {id:'sample-t2',title:'Confirm showing availability',due_date:null,completed:false,priority:'Normal'},
    {id:'sample-t3',title:'Review client notes',due_date:null,completed:false,priority:'Normal'},
  ]
};
