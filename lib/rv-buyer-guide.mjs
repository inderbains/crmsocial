import {PDFDocument, StandardFonts, rgb} from 'pdf-lib';

export const buyerGuideSections = [
 {title:"Choose your REALTOR®",intro:"A trusted professional can help you understand the market, evaluate properties and make informed decisions.",items:[
  ["Local knowledge and experience","Ask about neighbourhoods, recent comparable sales, experience with your property type and familiarity with local market conditions."],
  ["Interview potential agents","Discuss availability, communication style, experience negotiating and how the agent will guide you through the process."],
  ["Understand representation","At an open house, the host may represent the seller rather than you. Ask about representation, disclosure and your options before sharing confidential information."],
  ["Discuss services and fees","Review the scope of services, any buyer representation agreement, compensation and how payments would work before committing. Ask questions about any conflicts."],
  ["Respect existing relationships","If you already have an agent, let the open-house host know. Your agent can arrange showings and help you assess the property."],
  ["Build your professional team","Choose a mortgage professional and a lawyer or notary early. Ask for referrals, compare services and confirm each professional's role."]]},
 {title:"Prepare your financing",intro:"Set a budget. Preapproval helps, but is not a final mortgage commitment.",items:[
  ["Get mortgage preapproval","Ask about your borrowing limit, monthly payment, interest rate and conditions. Compare lenders and include ongoing ownership costs."],
  ["Know your down payment","Under 20% generally requires default insurance for eligible insured mortgages; lenders may require more."],
  ["Separate deposit and down payment","The negotiated offer deposit is normally credited toward the purchase price at completion, not an extra down payment."],
  ["Explore savings programs","Ask about the FHSA, Home Buyers' Plan and applicable programs; confirm eligibility and deadlines."]]},
 {title:"Find the right property",intro:"Look beyond listing photos. Think about how the home will work for your life, now and in the future.",items:[
  ["Define your must-haves","Set a price range and priorities: bedrooms, bathrooms, layout, outdoor space, parking, storage and accessibility. Distinguish essentials from preferences."],
  ["Walk through with purpose","Check natural light, layout, condition, ventilation, noise, storage and maintenance. Ask about renovations, permits and known issues."],
  ["Understand the neighbourhood","Visit at different times, test your commute and consider schools, transit, amenities, accessibility and future development."],
  ["Compare the value","Review comparable properties, recent sales and condition with your agent. Consider repairs, age, future upkeep and resale factors."],
  ["Review strata and property documents","Ask for property disclosures, title and relevant records. For strata, review bylaws, minutes, finances, depreciation reports, insurance and special levies."],
  ["Verify important details","Confirm parking and storage rights, measurements, zoning or permitted uses, included fixtures and any restrictions important to you."]]},
 {title:"Make an informed offer",intro:"Compare properties and prepare an offer that reflects your budget, priorities and the information available.",items:[
  ["Determine your offer strategy","Review comparable sales, days on market, condition and competing interest with your agent. Decide what price and terms work for you."],
  ["Consider the full offer","Review price, deposit, inclusions, exclusions, completion and possession dates. Understand the terms and deadlines before signing."],
  ["Protect your due diligence","Discuss suitable financing, inspection, title and document-review conditions. Arrange professional inspections as needed."],
  ["Negotiate with confidence","Your agent can help present terms, review counters and explain choices. An asking price or verbal discussion does not guarantee an agreement."],
  ["Manage subject removal","Track each condition and deadline. Confirm the required information and financing before signing a subject removal or waiver."],
  ["Know your commitments","An accepted agreement can create obligations. Ask your legal professional about applicable rescission rights, deadlines and consequences before removing conditions."]]},
 {title:"Property transfer tax",intro:"In BC, property transfer tax is generally based on fair market value when ownership is registered.",items:[
  ["First-time buyers","For qualifying homes up to $835,000, the first $500,000 of value is exempt (up to $8,000 in relief). Partial relief applies above $835,000 and below $860,000."],
  ["Newly built homes","A qualifying newly built principal residence may be fully exempt up to $1.1 million, with partial relief above that and below $1.15 million."],
  ["GST and other taxes","GST may apply to new homes. Rebates and additional taxes depend on the property and buyer."],
  ["Confirm eligibility","Ask your lawyer or notary to verify current rules, ownership, occupancy and any additional taxes before completion."]]},
 {title:"Budget for closing costs",intro:"Cash needed to buy a home is more than the down payment. Budget for upfront costs and ongoing ownership.",items:[
  ["Due diligence costs","Home inspection, specialist reports and a lender appraisal if required. Budget for these even if a purchase does not complete."],
  ["Legal and registration costs","Lawyer or notary fees, disbursements, title insurance if applicable, property transfer tax and GST when applicable."],
  ["Closing adjustments","Property taxes, strata fees and other prepaid or outstanding amounts may be apportioned at completion. Your legal professional prepares a statement."],
  ["Moving and setup","Home insurance, movers, utility connections, locks, cleaning, furnishings and immediate repairs."],
  ["Ongoing ownership costs","Mortgage, property tax, insurance, strata fees, utilities, maintenance, repairs and an emergency reserve."],
  ["Allow a cash cushion","Ask for quotes, an estimated closing statement and a reserve for unexpected expenses."]]},
 {title:"Prepare for completion",intro:"From accepted offer to keys, stay organized and confirm your deadlines with your professional team.",items:[
  ["Track dates and documents","Save the agreement, amendments and subject-removal dates. Confirm deposit instructions and keep a receipt."],
  ["Confirm financing","Satisfy lender and contract requirements. Confirm the mortgage for the specific home before removing financing conditions."],
  ["Prepare for signing","Coordinate funds, identification, documents, taxes and adjustments with your lawyer or notary. Verify payment instructions independently."],
  ["Arrange insurance and utilities","Confirm the insurance start date, utilities, internet and any strata move-in bookings or fees."],
  ["Complete and take possession","Confirm completion and possession dates separately, arrange keys and check property condition and included items as agreed."],
  ["Keep your records","Save your closing statement, contracts, inspections, warranty documents and contact information. Plan repairs and routine maintenance."]]}
];
export const guideSources = [
 ["Financial Consumer Agency of Canada: down payment","https://www.canada.ca/en/financial-consumer-agency/services/mortgages/down-payment.html"],
 ["Financial Consumer Agency of Canada: buying a home","https://www.canada.ca/en/financial-consumer-agency/services/buying-home.html"],
 ["BCFSA: real estate consumer resources","https://www.bcfsa.ca/public-resources/real-estate/protecting-real-estate-consumers"],
 ["BC: first-time home buyers","https://www2.gov.bc.ca/gov/content/taxes/property-taxes/property-transfer-tax/exemptions/first-time-home-buyers"],
 ["BC: newly built home exemption","https://www2.gov.bc.ca/gov/content/taxes/property-taxes/property-transfer-tax/exemptions/newly-built-home-exemption"]
];
export const defaultGuideBranding={headshot:false,agentLogo:false,brokerageLogo:true};
export function validateGuideBranding(value){
 if(value===undefined||value===null)return {...defaultGuideBranding};
 if(typeof value!=="object"||Array.isArray(value)||["headshot","agentLogo","brokerageLogo"].some(k=>typeof value[k]!=="boolean"))throw new Error("Invalid guide branding options.");
 return {headshot:value.headshot,agentLogo:value.agentLogo,brokerageLogo:value.brokerageLogo};
}
const rgbHex=h=>rgb(parseInt(h.slice(0,2),16)/255,parseInt(h.slice(2,4),16)/255,parseInt(h.slice(4,6),16)/255);
const ink=rgbHex("173D35"), deep=rgbHex("153C33"), cream=rgbHex("F7F5EF"), muted=rgbHex("52665D"), accent=rgbHex("D98348"), line=rgbHex("D6DCD3"), white=rgb(1,1,1);
const clean=(v,max=500)=>String(v??"").normalize("NFKC").replace(/[\u2010-\u2015]/g,"-").replace(/[\u2018\u2019]/g,"'").replace(/[\u201c\u201d]/g,'"').replace(/[^\x20-\x7e\xa0-\xff\n]/g," ").trim().slice(0,max);
export function validateBuyerGuide(value) {
 if (!Array.isArray(value)||![4,7].includes(value.length)) throw new Error("The guide needs seven chapters.");
 // Preserve edited original chapters and insert the three new chapters.
 const expanded=value.length===4?[buyerGuideSections[0],value[0],value[1],value[2],buyerGuideSections[4],buyerGuideSections[5],value[3]]:value;
 return expanded.map(s=>{
  if(typeof s?.title!=="string"||typeof s.intro!=="string"||!Array.isArray(s.items)||s.items.length<3||s.items.length>6) throw new Error("Each guide chapter needs a title, introduction and three to six topics.");
  const bound=(v,n)=>{if(typeof v!=="string"||!v.trim()||v.length>n)throw new Error("A buyer guide field is empty or too long.");return v.trim()};
  return {title:bound(s.title,48),intro:bound(s.intro,220),items:s.items.map(t=>{if(!Array.isArray(t)||t.length!==2)throw new Error("Invalid guide topic.");return [bound(t[0],56),bound(t[1],380)];})};
 });
}
export async function createBuyerGuidePdf({brokerage,agentName,agentEmail,agentPhone,logo,logoMime,agentLogo,agentLogoMime,headshot,headshotMime,branding,sections=buyerGuideSections,sample=false}={}) {
 const chapters=validateBuyerGuide(sections), doc=await PDFDocument.create();
 const regular=await doc.embedFont(StandardFonts.Helvetica), bold=await doc.embedFont(StandardFonts.HelveticaBold), serif=await doc.embedFont(StandardFonts.TimesRoman);
 doc.setTitle("Your guide to buying a home");doc.setAuthor(clean(brokerage,100)||"RealVolt");
 const W=612,H=792,M=48, CW=W-2*M;
 const brokerageName=clean(brokerage,100)||"Your real estate brokerage";
 const choices=validateGuideBranding(branding);
 async function embed(bytes,mime,limit){
  if(!bytes||bytes.length>limit)return null;
  try{const img=mime==="image/png"?await doc.embedPng(bytes):mime==="image/jpeg"?await doc.embedJpg(bytes):null;return img&&img.width>0&&img.height>0&&img.width*img.height<=16000000?img:null}catch{return null;}
 }
 const badge=choices.brokerageLogo?await embed(logo,logoMime,700000):null;
 const agentMark=choices.agentLogo?await embed(agentLogo,agentLogoMime,1500000):null;
 const portrait=choices.headshot?await embed(headshot,headshotMime,2500000):null;
 const write=(p,t,x,y,size,font=regular,color=ink)=>p.drawText(clean(t,1000),{x,y,size,font,color});
 const wrap=(p,t,x,y,w,size=12,lead=17,font=regular,color=muted)=>{
  const words=clean(t,2000).split(/\s+/), rows=[];let row="";
  for(const word of words){let part=word;while(font.widthOfTextAtSize(part,size)>w){let end=1;while(end<part.length&&font.widthOfTextAtSize(part.slice(0,end+1),size)<=w)end++;if(row){rows.push(row);row=""}rows.push(part.slice(0,end));part=part.slice(end);}const next=row?row+" "+part:part;if(font.widthOfTextAtSize(next,size)>w){rows.push(row);row=part;}else row=next;}
  if(row)rows.push(row);
  for(const r of rows){write(p,r,x,y,size,font,color);y-=lead;} return y;
 };
 const rect=(p,x,y,w,h,color)=>p.drawRectangle({x,y,width:w,height:h,color});
 const rule=(p,x,y,x2,col=line)=>p.drawLine({start:{x,y},end:{x:x2,y},thickness:.8,color:col});
 const pale=rgbHex("E9EDE4"), light=rgbHex("DCE7DF");
 const boxImage=(p,img,x,y,w,h,label,placeholder=false)=>{
  if(!img&&!placeholder)return;
  rect(p,x,y,w,h,white);
  if(img){const scale=Math.min((w-12)/img.width,(h-12)/img.height);p.drawImage(img,{x:x+(w-img.width*scale)/2,y:y+(h-img.height*scale)/2,width:img.width*scale,height:img.height*scale});}
  else wrap(p,label,x+10,y+h/2+4,w-20,9,13,bold,muted);
 };
 const brand=(p,dark=false)=>{const col=dark?white:ink;const show=badge||(sample&&choices.brokerageLogo&&dark);wrap(p,brokerageName,M,746,show?360:516,14,17,bold,col);boxImage(p,badge,W-M-108,718,108,46,"Brokerage logo",sample&&choices.brokerageLogo&&dark);};
 const footer=(p,n,dark=false)=>{rule(p,M,51,W-M,dark?rgbHex("719087"):line);write(p,"HOME BUYER'S GUIDE  /  BRITISH COLUMBIA",M,30,8,bold,dark?white:muted);write(p,String(n).padStart(2,"0")+" / 08",W-M-39,30,8,bold,dark?white:muted);};
 const cover=doc.addPage([W,H]);rect(cover,0,0,W,H,deep);brand(cover,true);rule(cover,M,699,W-M,rgbHex("719087"));
 rect(cover,M,654,30,5,accent);write(cover,"YOUR COMPLETE HOME BUYING GUIDE",M,625,10,bold,white);
 write(cover,"Your guide to",M,549,48,serif,white);write(cover,"buying a home.",M,494,48,serif,white);
 wrap(cover,"A practical British Columbia guide - from choosing your agent and preparing your finances to the moment you receive your keys.",M,450,492,15,23,regular,light);
 const hasPortrait=portrait||(sample&&choices.headshot);
 rect(cover,M,116,280,243,rgbHex("224C40"));write(cover,"YOUR REAL ESTATE CONTACT",M+18,333,9,bold,rgbHex("F1C39D"));
 let yy=wrap(cover,clean(agentName,100)||"Your real estate agent",M+18,300,244,20,24,serif,white);
 for(const v of [agentEmail,agentPhone])if(v)yy=wrap(cover,v,M+18,yy-8,244,10,15,regular,white);
 if(yy<197)throw new Error("Agent contact details are too long for the guide.");
 boxImage(cover,agentMark,M+18,137,130,49,"Agent logo",sample&&choices.agentLogo);
 if(!agentMark&&!(sample&&choices.agentLogo))wrap(cover,"Your agent is here to help.",M+18,165,244,11,16,regular,light);
 if(hasPortrait){boxImage(cover,portrait,348,116,216,243,"Agent headshot from profile",sample&&choices.headshot);}
 else{
  const draw=(x,y,x2,y2)=>cover.drawLine({start:{x,y},end:{x:x2,y:y2},color:rgbHex("8EA99A"),thickness:1.2});
  [[350,269,455,370],[455,370,559,269],[369,286,369,143],[541,286,541,143],[369,143,541,143],[435,143,435,224],[435,224,474,224],[474,224,474,143],[385,250,415,250],[415,250,415,285],[415,285,385,285],[385,285,385,250],[491,250,521,250],[521,250,521,285],[521,285,491,285],[491,285,491,250]].forEach(v=>draw(...v));
 }
 if(sample)write(cover,"SAMPLE PREVIEW  /  OPTIONAL PROFILE BRANDING",M,77,9,bold,rgbHex("F1C39D"));footer(cover,1,true);
 const titles=["NEXT: PREPARE YOUR FINANCING","NEXT: FIND THE RIGHT PROPERTY","NEXT: MAKE AN INFORMED OFFER","NEXT: PROPERTY TRANSFER TAX","NEXT: BUDGET FOR CLOSING COSTS","NEXT: PREPARE FOR COMPLETION"];
 function table(p,y,heading,rows){
  write(p,heading,M,y,10,bold,ink);y-=13;
  for(let k=0;k<rows.length;k++){
   const row=rows[k];rect(p,M,y-18,CW,18,k===0?deep:k%2?white:pale);
   write(p,row[0],M+10,y-13,10,k===0?bold:regular,k===0?white:ink);
   write(p,row[1],M+303,y-13,10,k===0?bold:regular,k===0?white:ink);y-=18;
  }
  return y-13;
 }
 for(let i=0;i<chapters.length;i++){
  const p=doc.addPage([W,H]);rect(p,0,0,W,H,cream);brand(p);rule(p,M,699,W-M);
  write(p,"STEP "+String(i+1).padStart(2,"0"),M,668,10,bold,accent);
  let y=wrap(p,chapters[i].title,M,630,CW,32,37,serif,ink)-4;
  y=wrap(p,chapters[i].intro,M,y,CW,12,17,regular,muted)-15;
  for(let j=0;j<chapters[i].items.length;j++){
   const [heading,body]=chapters[i].items[j];rule(p,M,y+5,W-M);write(p,"0"+(j+1),M,y-11,11,bold,accent);
   y=wrap(p,heading,M+39,y-10,CW-39,13,15,bold,ink)-1;
   y=wrap(p,body,M+39,y,CW-39,11,14,regular,muted)-(i===1||i===5?6:10);
  }
  if(i===1){
   y=table(p,y,"CANADA: MINIMUM DOWN PAYMENT EXAMPLES",[
    ["Home price","Minimum down payment"],["$500,000","$25,000"],["$750,000","$50,000"],["$800,000","$55,000"],["$1,000,000","$75,000"],["$1,250,000","$100,000"],["$1,500,000","$300,000"]]);
   y=wrap(p,"5% up to $500,000; for prices above $500,000 and below $1.5M, 5% of first $500,000 plus 10% of remainder; $1.5M+ requires 20%. As of Dec. 2026. Source: FCAC.",M,y,CW,9,12,regular,muted);
  }
  if(i===4){
   y=table(p,y,"BC: GENERAL PROPERTY TRANSFER TAX RATES",[
    ["Portion of fair market value","Tax rate"],["First $200,000","1%"],["Over $200,000 to $2 million","2%"],["Over $2 million","3%"],["Residential portion over $3 million","Additional 2%"]]);
   y=wrap(p,"Example: on $800,000, general tax is $14,000 before exemptions; if fully eligible for the $8,000 first-time buyer relief, $6,000 remains. As of Dec. 2026. Source: Province of BC.",M,y,CW,9,12,regular,muted);
  }
  if(i===5){
   rect(p,M,y-64,CW,62,pale);write(p,"EXAMPLE: $800,000 HOME",M+12,y-16,10,bold,ink);
   wrap(p,"FCAC suggests 1.5% to 4% for closing costs: $12,000 to $32,000, separate from the down payment. Actual costs may be higher.",M+12,y-33,CW-24,11,15,regular,muted);y-=74;
  }
  if(i===6){
   if(y<170)throw new Error("Guide content is too long for the page. Shorten the final chapter.");
   rect(p,M,76,CW,87,pale);write(p,"FURTHER READING & SOURCES",M+12,150,10,bold,ink);
   write(p,"Financial Consumer Agency of Canada: canada.ca (Buying a home; Down payment)",M+12,136,8.5,regular,muted);
   write(p,"BCFSA: bcfsa.ca (Protecting Real Estate Consumers)",M+12,125,8.5,regular,muted);
   write(p,"Province of BC: gov.bc.ca (Property Transfer Tax; exemptions)",M+12,114,8.5,regular,muted);
   write(p,"Information reviewed December 2026. Rules and eligibility may change.",M+12,102,8.5,bold,ink);
   wrap(p,"General information only; confirm with your legal, tax and mortgage professionals.",M+12,89,CW-24,8,9,regular,muted);
  }else{
   if(y<119)throw new Error("Guide content is too long for the page. Shorten chapter "+(i+1)+".");
   rect(p,M,76,CW,35,pale);write(p,titles[i],M+12,90,10,bold,ink);
  }
  footer(p,i+2);
 }
 return Buffer.from(await doc.save());
}
