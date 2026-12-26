'use client';

import {useEffect,useState} from 'react';
import {getSupabase} from '../lib/supabase';
import {completedSideTotals,type SideDeal} from '../lib/transaction-sides.mjs';

type Agent = {id:string;user_id:string|null;full_name:string};
type Props = {office?:boolean;userId:string;profile:string;from:string;to:string;today:string;revision:number};

// A separate production report: closing dates and transaction sides, not payout dates or commission amounts.
export default function TransactionSideReport({office=false,userId,profile,from,to,today,revision}:Props) {
  const [deals,setDeals]=useState<SideDeal[]>([]);
  const [agents,setAgents]=useState<Agent[]>([]);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  const valid=!!from&&!!to&&from<=to&&to<=today;
  useEffect(()=>{
    let live=true;
    setDeals([]);setAgents([]);setError('');setLoading(true);
    if(!valid){setLoading(false);return;}
    void (async()=>{
      try {
        const db=getSupabase();
        if(!db)throw new Error('Supabase is not configured.');
        let brokerage:string|null=null,owner=userId,profiles:Agent[]=[];
        if(office){
          const tenant=await db.rpc('current_brokerage');
          if(tenant.error)throw tenant.error;
          if(typeof tenant.data!=='string'||!tenant.data)throw new Error('No active brokerage membership.');
          brokerage=tenant.data;
          for(let start=0;;start+=1000){
            const result=await db.from('office_agents').select('id,user_id,full_name').eq('brokerage_id',brokerage).order('id').range(start,start+999);
            if(result.error)throw result.error;
            profiles.push(...(result.data||[]));
            if((result.data||[]).length<1000)break;
          }
          if(profile){
            owner=profiles.find(p=>p.id===profile)?.user_id||'';
            if(!owner){if(live){setAgents(profiles);setDeals([]);}return;}
          }else owner='';
        }else if(!owner)throw new Error('No agent selected.');
        const out:SideDeal[]=[];
        for(let start=0;;start+=1000){
          // Existing deal_files RLS remains authoritative; never query other tenants or private drafts.
          let q=db.from('deal_files').select('id,user_id,kind,representation,review_status,rv_stage,rv_completed_date,rv_deleted_at')
            .eq('kind','Sale').eq('review_status','Approved').in('rv_stage',['Completed','Archived'])
            .is('rv_deleted_at',null).gte('rv_completed_date',from).lte('rv_completed_date',to);
          if(brokerage)q=q.eq('brokerage_id',brokerage);
          if(owner)q=q.eq('user_id',owner);
          const result=await q.order('id').range(start,start+999);
          if(result.error)throw result.error;
          out.push(...(result.data||[]));
          if((result.data||[]).length<1000)break;
        }
        if(live){setAgents(profiles);setDeals(out);}
      }catch(e){if(live)setError((e as Error).message);}
      finally{if(live)setLoading(false);}
    })();
    return()=>{live=false;};
  },[office,userId,profile,from,to,today,valid,revision]);
  const totals=completedSideTotals(deals,from,to,today);
  const owners=[...new Set(deals.map(d=>d.user_id))];
  const groups=owners.map(id=>({id,name:agents.find(a=>a.user_id===id)?.full_name||'Agent profile unavailable',...completedSideTotals(deals.filter(d=>d.user_id===id),from,to,today)})).sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name));
  if(!valid)return null;
  return <section aria-label="Completed transaction sides" style={{margin:'20px 0'}}>
    <h3>Transaction production · completed sides</h3>
    <p className="hint">Actual completion dates: {from} to {to}. Counts approved completed sales visible to your account, whether or not commission has been paid.</p>
    {loading?<p role="status">Loading transaction sides…</p>:error?<p role="alert" className="notice">Transaction sides unavailable: {error}</p>:<>
      <div className="crm-stats">{[[totals.buyer,'Buyer sides'],[totals.seller,'Seller sides'],[totals.total,'Total recorded sides']].map(([n,label])=><div className="stat" key={label}><div><strong>{n}</strong><p>{label}</p></div></div>)}</div>
      {totals.unknown>0&&<p className="notice">{totals.unknown} completed sale(s) have no recognized side and are excluded from the side total.</p>}
      {office&&groups.length>0&&<div className="panel report-scroll"><table className="crm-table"><thead><tr><th>Agent</th><th>Buyer sides</th><th>Seller sides</th><th>Total sides</th><th>Unclassified</th></tr></thead><tbody>{groups.map(g=><tr key={g.id}><td>{g.name}</td><td>{g.buyer}</td><td>{g.seller}</td><td>{g.total}</td><td>{g.unknown}</td></tr>)}</tbody></table></div>}
      {!deals.length&&<p>No approved completed sales in this period.</p>}
      <p className="hint">Each recorded sale contributes one side according to the file's buyer/seller representation. Listings, conditional offers, collapsed and deleted files are not counted.</p>
    </>}
  </section>;
}
