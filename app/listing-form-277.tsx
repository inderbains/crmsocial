'use client';
import {useState,type CSSProperties} from 'react';
import {expandLegacyListingAddress,type ListingFormDetails} from '../lib/rv271-smart-form-prefill';

type CoreListing={mls_number:string;pid:string;legal_description:string;price:number|null;listing_date:string|null};
type Props={deal:CoreListing;details:ListingFormDetails;expiry:string;busy:boolean;onChange:(patch:Partial<CoreListing>)=>void;onDetails:(details:ListingFormDetails)=>void;onExpiry:(expiry:string)=>void};
const columns:CSSProperties={display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,180px),1fr))',gap:'14px 16px',alignItems:'end'};
const section:CSSProperties={margin:'22px 0',padding:0,border:0,minWidth:0};
const legend:CSSProperties={fontWeight:700,fontSize:16,marginBottom:12,padding:0};

export default function ListingForm({deal,details,expiry,busy,onChange,onDetails,onExpiry}:Props){
 const [sellerCount,setSellerCount]=useState(()=>details.seller3?3:details.seller2?2:1);
 const count=Math.max(sellerCount,details.seller3?3:details.seller2?2:1);
 const change=(key:keyof ListingFormDetails,value:string)=>onDetails({...details,[key]:value});
 function removeSeller(index:number){
  const names=[details.seller1,details.seller2,details.seller3];if(index<=0||index>=count)return;
  if(names[index].trim()&&!window.confirm('Remove this seller from the listing?'))return;
  names.splice(index,1);names.push('');
  onDetails({...details,seller1:names[0],seller2:names[1],seller3:names[2]});setSellerCount(count-1);
 }
 function detailField(key:keyof ListingFormDetails,label:string,opts:{required?:boolean;placeholder?:string;type?:string;maxLength?:number;style?:CSSProperties}={}){
  return <div className="field" style={opts.style}><label htmlFor={'listing-'+key}>{label}</label><input id={'listing-'+key} autoComplete="off" type={opts.type||'text'} maxLength={opts.maxLength||150} required={opts.required} placeholder={opts.placeholder} value={details[key]} disabled={busy} onChange={e=>change(key,e.target.value)}/></div>;
 }
 return <>
  <fieldset style={section}>
   <legend style={legend}>Seller(s)</legend>
   {Array.from({length:count},(_,i)=>{const k=(['seller1','seller2','seller3'] as const)[i];return <div key={k} style={{display:'flex',alignItems:'end',gap:10,marginBottom:12}}>
    {detailField(k,'Seller '+(i+1)+' legal name',{required:true,style:{flex:1,minWidth:0}})}
    {i>0&&<button className="btn" type="button" disabled={busy} aria-label={'Remove seller '+(i+1)} onClick={()=>removeSeller(i)} style={{marginBottom:8}}>Remove</button>}
   </div>})}
   {count<3&&<button type="button" className="btn" disabled={busy} onClick={()=>setSellerCount(count+1)}>＋ Add seller</button>}
   <details style={{marginTop:16}}><summary style={{cursor:'pointer',fontWeight:600}}>Seller contact and mailing address (optional)</summary>
    <div style={{...columns,marginTop:14}}>
     {detailField('sellerUnit','Unit number')}
     {detailField('sellerAddress','Mailing street address',{style:{gridColumn:'span 1'}})}
     {detailField('sellerCity','City')}
     {detailField('sellerProvince','Province')}
     {detailField('sellerPostal','Postal code')}
     {detailField('sellerPhone','Telephone',{type:'tel'})}
     {detailField('sellerCell','Cell number',{type:'tel'})}
    </div>
   </details>
   <p className="hint" style={{marginTop:12}}>Listing brokerage and designated Realtor details are filled from your RealVolt profiles.</p>
  </fieldset>
  <fieldset style={section}>
   <legend style={legend}>1. Listing authority and term</legend>
   <div style={columns}>
    <div className="field"><label htmlFor="deal-listing_date">Effective date (listing start)</label><input id="deal-listing_date" type="date" required disabled={busy} value={deal.listing_date||''} onChange={e=>onChange({listing_date:e.target.value||null})}/></div>
    <div className="field"><label htmlFor="deal-expiry">Expiry date</label><input id="deal-expiry" required type="date" min={deal.listing_date||undefined} disabled={busy} value={expiry} onChange={e=>onExpiry(e.target.value)}/></div>
   </div>
  </fieldset>
  <fieldset style={section}>
   <legend style={legend}>2. Property</legend>
   {details.addressMode==='legacy'?<>
    {detailField('legacyAddress','Property address (previously saved)',{required:true,maxLength:500})}
    <button type="button" className="btn" disabled={busy} onClick={()=>onDetails(expandLegacyListingAddress(details))}>Use separate address fields</button>
   </>:<div style={columns}>
    {detailField('propertyUnit','Unit number')}
    {detailField('propertyHouse','House number')}
    {detailField('propertyStreet','Street name',{required:true,placeholder:'e.g. 64',maxLength:250})}
    {detailField('propertyType','Street type',{placeholder:'e.g. Avenue'})}
    {detailField('propertyDirection','Street direction (if applicable)',{placeholder:'e.g. NE'})}
    {detailField('propertyCity','City / town / municipality',{required:true})}
    {detailField('propertyPostal','Postal code')}
   </div>}
   <div style={{...columns,marginTop:14}}>
    <div className="field"><label htmlFor="deal-pid">PID</label><input id="deal-pid" required maxLength={500} value={deal.pid} disabled={busy} onChange={e=>onChange({pid:e.target.value})}/></div>
    {detailField('otherPids','Other PID(s) (if applicable)',{maxLength:500})}
   </div>
   <div className="field"><label htmlFor="deal-legal_description">Legal description</label><textarea id="deal-legal_description" required rows={3} maxLength={500} value={deal.legal_description} disabled={busy} onChange={e=>onChange({legal_description:e.target.value})}/></div>
  </fieldset>
  <fieldset style={section}>
   <legend style={legend}>3. Terms of sale</legend>
   <div style={columns}>
    <div className="field"><label htmlFor="deal-price">Listing price (CAD)</label><input id="deal-price" type="number" min="0" step=".01" required value={deal.price??''} disabled={busy} onChange={e=>onChange({price:e.target.value?Number(e.target.value):null})}/></div>
    {detailField('saleTerms','Terms (optional)',{maxLength:500})}
   </div>
   <p className="hint">Enter commission terms directly on page 3 of the MLS contract in Document Kit.</p>
  </fieldset>
  <fieldset style={section}>
   <legend style={legend}>MLS® office use</legend>
   <div className="field"><label htmlFor="deal-mls_number">MLS number (if assigned)</label><input id="deal-mls_number" maxLength={500} disabled={busy} value={deal.mls_number} onChange={e=>onChange({mls_number:e.target.value})}/></div>
  </fieldset>
 </>;
}
