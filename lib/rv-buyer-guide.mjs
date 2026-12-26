import {PDFDocument, StandardFonts, rgb} from 'pdf-lib';

export const buyerGuideSections = [
 {title:"Start with a plan",intro:"A great purchase begins with a clear idea of what matters to you, and what you can comfortably afford.",items:[
  ["Know your budget","Speak with a mortgage professional about your options, down payment and monthly costs. A preapproval is useful, but it is not a final mortgage commitment."],
  ["Choose your priorities","List your must-haves: neighbourhood, commute, bedrooms, outdoor space, accessibility and parking. Separate essentials from nice-to-haves."],
  ["Build your team","Choose a real estate professional and discuss representation and services. Arrange a lender or mortgage broker and a lawyer or notary early."]]},
 {title:"Find the right property",intro:"Look beyond the listing photos. Think about how the home will work for your life, now and in the future.",items:[
  ["Walk through with purpose","Check natural light, layout, ventilation, noise, storage and maintenance. Ask about renovations, permits and known issues."],
  ["Understand the neighbourhood","Visit at different times, test your commute and explore nearby amenities. Check local plans if future development matters to you."],
  ["Review the documents","Ask about the property disclosure, title and relevant records. For strata properties, review documents, bylaws, minutes, financial information and possible special levies."]]},
 {title:"Make an informed offer",intro:"Your agent can help you compare properties and prepare an offer that reflects your priorities and the information available.",items:[
  ["Consider the full offer","Review the price, deposit, inclusions, completion and possession dates, and any conditions. Understand each term before signing."],
  ["Protect your due diligence","Discuss appropriate financing, inspection, title and document-review conditions with your agent and legal professional. Arrange professional inspections as needed."],
  ["Know your commitments","An accepted agreement can create important obligations. Ask your legal professional about any applicable rescission rights, deadlines and consequences before removing conditions."]]},
 {title:"Prepare for completion",intro:"From accepted offer to keys, stay organized and confirm your deadlines with your professional team.",items:[
  ["Confirm financing","Work with your lender to satisfy its requirements and confirm the mortgage for the specific property. Keep your financial circumstances stable."],
  ["Budget for more than the price","Plan for legal or notary fees, inspection, property transfer tax if applicable, adjustments, insurance, moving and ongoing maintenance."],
  ["Get ready for possession","Coordinate funds and signing with your legal professional. Arrange utilities and insurance, confirm the condition and possession arrangements, and keep your records."]]}
];
export const guideSources = [
 ["Financial Consumer Agency of Canada","https://www.canada.ca/en/financial-consumer-agency/services/buying-home.html"],
 ["BC Financial Services Authority","https://www.bcfsa.ca/public-resources/real-estate/buying-home/search"]
];
const rgbHex=h=>rgb(parseInt(h.slice(0,2),16)/255,parseInt(h.slice(2,4),16)/255,parseInt(h.slice(4,6),16)/255);
const ink=rgbHex("173D35"), deep=rgbHex("153C33"), cream=rgbHex("F7F5EF"), muted=rgbHex("52665D"), accent=rgbHex("D98348"), line=rgbHex("D6DCD3"), white=rgb(1,1,1);
const clean=(v,max=500)=>String(v??"").normalize("NFKC").replace(/[\u2010-\u2015]/g,"-").replace(/[\u2018\u2019]/g,"'").replace(/[\u201c\u201d]/g,'"').replace(/[^\x20-\x7e\xa0-\xff\n]/g," ").trim().slice(0,max);
export function validateBuyerGuide(value) {
 if (!Array.isArray(value)||value.length!==4) throw new Error("The guide needs four chapters.");
 return value.map(s=>{
  if(typeof s?.title!=="string"||typeof s.intro!=="string"||!Array.isArray(s.items)||s.items.length!==3) throw new Error("Each guide chapter needs a title, introduction and three topics.");
  const bound=(v,n)=>{if(typeof v!=="string"||!v.trim()||v.length>n)throw new Error("A buyer guide field is empty or too long.");return v.trim()};
  return {title:bound(s.title,48),intro:bound(s.intro,220),items:s.items.map(t=>{if(!Array.isArray(t)||t.length!==2)throw new Error("Invalid guide topic.");return [bound(t[0],56),bound(t[1],380)];})};
 });
}
export async function createBuyerGuidePdf({brokerage,agentName,agentEmail,agentPhone,logo,logoMime,sections=buyerGuideSections,sample=false}={}) {
 const chapters=validateBuyerGuide(sections), doc=await PDFDocument.create();
 const regular=await doc.embedFont(StandardFonts.Helvetica), bold=await doc.embedFont(StandardFonts.HelveticaBold), serif=await doc.embedFont(StandardFonts.TimesRoman);
 doc.setTitle("Your guide to buying a home");doc.setAuthor(clean(brokerage,100)||"RealVolt");
 const W=612,H=792,M=48, CW=W-2*M;
 const brokerageName=clean(brokerage,100)||"Your real estate brokerage";
 let badge=null;
 if(logo&&logo.length<=700000){try{badge=logoMime==="image/png"?await doc.embedPng(logo):logoMime==="image/jpeg"?await doc.embedJpg(logo):null}catch{}}
 const write=(p,t,x,y,size,font=regular,color=ink)=>p.drawText(clean(t,1000),{x,y,size,font,color});
 const wrap=(p,t,x,y,w,size=12,lead=17,font=regular,color=muted)=>{
  const words=clean(t,2000).split(/\s+/), rows=[];let row="";
  for(const word of words){let part=word;while(font.widthOfTextAtSize(part,size)>w){let end=1;while(end<part.length&&font.widthOfTextAtSize(part.slice(0,end+1),size)<=w)end++;if(row){rows.push(row);row=""}rows.push(part.slice(0,end));part=part.slice(end);}const next=row?row+" "+part:part;if(font.widthOfTextAtSize(next,size)>w){rows.push(row);row=part;}else row=next;}
  if(row)rows.push(row);
  for(const r of rows){write(p,r,x,y,size,font,color);y-=lead;} return y;
 };
 const rect=(p,x,y,w,h,color)=>p.drawRectangle({x,y,width:w,height:h,color});
 const rule=(p,x,y,x2,col=line)=>p.drawLine({start:{x,y},end:{x:x2,y},thickness:.8,color:col});
 const brand=(p,dark=false)=>{const col=dark?white:ink;wrap(p,brokerageName,M,746,badge?390:516,14,17,bold,col);if(badge){const scale=Math.min(104/badge.width,42/badge.height,1);const w=badge.width*scale,h=badge.height*scale;p.drawImage(badge,{x:W-M-w,y:758-h,width:w,height:h});}};
 const footer=(p,n,dark=false)=>{rule(p,M,51,W-M,dark?rgbHex("719087"):line);write(p,"HOME BUYER'S GUIDE  /  BRITISH COLUMBIA",M,30,8,bold,dark?white:muted);write(p,String(n).padStart(2,"0")+" / 05",W-M-39,30,8,bold,dark?white:muted);};
 const cover=doc.addPage([W,H]);rect(cover,0,0,W,H,deep);brand(cover,true);rule(cover,M,699,W-M,rgbHex("719087"));
 rect(cover,M,654,30,5,accent);write(cover,"A PRACTICAL GUIDE FOR YOUR NEXT MOVE",M,625,10,bold,white);
 write(cover,"Your guide to",M,549,48,serif,white);write(cover,"buying a home.",M,494,48,serif,white);
 wrap(cover,"From the first viewing to the moment you receive your keys - a thoughtful approach to finding the right home.",M,450,455,15,23,regular,rgbHex("DCE7DF"));
 // Simple architectural line illustration, native editable PDF vector geometry.
 const draw=(x,y,x2,y2)=>cover.drawLine({start:{x,y},end:{x:x2,y:y2},color:rgbHex("8EA99A"),thickness:1.2});
 [[328,306,441,398],[441,398,551,306],[344,319,344,185],[535,319,535,185],[344,185,535,185],[421,185,421,265],[421,265,461,265],[461,265,461,185],[368,273,400,273],[400,273,400,309],[400,309,368,309],[368,309,368,273],[483,273,515,273],[515,273,515,309],[515,309,483,309],[483,309,483,273],[309,174,563,174]].forEach(a=>draw(...a));
 rect(cover,M,118,253,242,rgbHex("224C40"));write(cover,"YOUR REAL ESTATE CONTACT",M+18,331,9,bold,rgbHex("F1C39D"));let yy=wrap(cover,clean(agentName,100)||"Your real estate agent",M+18,300,217,20,24,serif,white);for(const v of [agentEmail,agentPhone])if(v)yy=wrap(cover,v,M+18,yy-12,217,10,15,regular,white);
 wrap(cover,"Questions about your next move? Your agent is here to help.",M+18,190,217,11,16,regular,rgbHex("DCE7DF"));if(sample)write(cover,"SAMPLE PREVIEW  /  BROKERAGE BRANDING",M,77,9,bold,rgbHex("F1C39D"));footer(cover,1,true);
 for(let i=0;i<chapters.length;i++){
  const p=doc.addPage([W,H]);rect(p,0,0,W,H,cream);brand(p);rule(p,M,699,W-M);
  write(p,"STEP 0"+(i+1),M,668,10,bold,accent);
  let y=wrap(p,chapters[i].title,M,626,CW,34,40,serif,ink)-7;
  y=wrap(p,chapters[i].intro,M,y,CW,13,19,regular,muted)-22;
  for(let j=0;j<3;j++){
   const [heading,body]=chapters[i].items[j];rule(p,M,y+8,W-M);write(p,"0"+(j+1),M,y-14,12,bold,accent);
   y=wrap(p,heading,M+42,y-14,CW-42,15,19,bold,ink)-5;
   y=wrap(p,body,M+42,y,CW-42,12,17,regular,muted)-17;
  }
  if(i===3){
   if(y<170)throw new Error("Guide content is too long for the page. Shorten the last chapter.");
   rect(p,M,75,CW,87,rgbHex("E9EDE4"));
   write(p,"FURTHER READING",M+13,145,9,bold,ink);
   write(p,"FCAC: canada.ca  |  Search: Buying a home",M+13,127,9,regular,muted);
   write(p,"BCFSA: bcfsa.ca  |  Search: Buying a home",M+13,113,9,regular,muted);
   wrap(p,"General information only. Confirm current requirements with your legal, tax and mortgage professionals.",M+13,96,CW-26,8.5,11,regular,muted);
  }else{
   if(y<116)throw new Error("Guide content is too long for the page. Shorten the chapter.");
   rect(p,M,76,CW,37,rgbHex("E9EDE4"));write(p,["NEXT: FIND THE RIGHT PROPERTY","NEXT: MAKE AN INFORMED OFFER","NEXT: PREPARE FOR COMPLETION"][i],M+13,91,10,bold,ink);
  }
  footer(p,i+2);
 }
 return Buffer.from(await doc.save());
}
