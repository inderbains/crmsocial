export type Brand={name:string;website:string;color:string};
export type DesignFormat='square'|'portrait'|'story';
export const designFormats:Record<DesignFormat,{label:string;width:number;height:number}>={
 square:{label:'Square post · 1080 × 1080',width:1080,height:1080},
 portrait:{label:'Portrait post · 1080 × 1350',width:1080,height:1350},
 story:{label:'Story / Reel cover · 1080 × 1920',width:1080,height:1920},
};
export function designSize(format?:string){return designFormats[(format||'square') as DesignFormat]||designFormats.square;}
export function exportFilename(draft:Draft){const subject=(draft.listingAddress||draft.title||'social-design').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,55)||'social-design';return `realvolt-${subject}-${draft.format||'square'}.png`;}

/** All new fields are optional to keep old social_drafts payloads readable. */
export type Draft={
  purpose?:'organic'|'ad';
  _id?:string;template:number;title:string;caption:string;platform:string;date:string;photo:string;
  listingId?:string;listingAddress?:string;listingPrice?:string;
  beds?:string;baths?:string;propertyArea?:string;
  agentName?:string;agentPhone?:string;agentEmail?:string;brokerageName?:string;
  format?:DesignFormat;accentColor?:string;callToAction?:string;subheading?:string;
  agentPhoto?:string;brokerageLogo?:string;showAgent?:boolean;showPrice?:boolean;
  photoGallery?:string[];photoSource?:'sample'|'upload'|'property';
  /** Planning-only fields; live Meta publishing is not enabled. */
  channels?:Array<'Facebook'|'Instagram'>;
  scheduleStatus?:'draft'|'planned'|'ready'|'archived';
  scheduleTimezone?:string;

};
export const defaultBrand:Brand={name:'Your brand',website:'yourwebsite.com',color:'#235e49'};
export const photos=['https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?w=1000&auto=format&fit=crop','https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?w=1000&auto=format&fit=crop','https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?w=1000&auto=format&fit=crop','https://images.unsplash.com/photo-1600047509807-ba8f99d2cdde?w=1000&auto=format&fit=crop'];
// IMPORTANT: append instead of reordering. Existing drafts store a numeric template ID.
export const templates=[
 {name:'The Modern Listing',category:'Just listed',title:'A new place. A new beginning.',style:'',photo:0},
 {name:'Open Door',category:'Open house',title:'Come on in.',style:'editorial',photo:1},
 {name:'A Beautiful Next Chapter',category:'Just sold',title:'Made a move. Made it home.',style:'dark',photo:2},
 {name:'Local Perspective',category:'Market update',title:'Your market. In focus.',style:'',photo:3},
 {name:'Quiet Luxury',category:'Just listed',title:'Extraordinary every day.',style:'dark',photo:0},
 {name:'Sunday Showing',category:'Open house',title:'Find your next chapter.',style:'',photo:2},
 {name:'The Closing Note',category:'Just sold',title:'Another home. Another story.',style:'editorial',photo:3},
 {name:'Neighbourhood Notes',category:'Education',title:'Good advice. Great moves.',style:'editorial',photo:1},
 {name:'Price Improvement',category:'Price reduction',title:'A NEW PRICE. NEW POSSIBILITIES.',style:'dark',photo:2},
 {name:'Home Value Campaign',category:'Seller leads',title:'WHAT IS YOUR HOME WORTH?',style:'editorial',photo:0},
 {name:'Buyer Search Campaign',category:'Buyer leads',title:'YOUR NEXT HOME STARTS HERE.',style:'',photo:1},
 {name:'Just Listed Ad',category:'Meta ads',title:'JUST LISTED. BOOK YOUR TOUR.',style:'dark',photo:0},
 {name:'Just Sold Ad',category:'Meta ads',title:'JUST SOLD. WHAT ABOUT YOUR HOME?',style:'editorial',photo:3},
 {name:'Signature Just Listed',category:'Just listed',title:'JUST LISTED',style:'signature',photo:0},
 {name:'Signature Just Sold',category:'Just sold',title:'JUST SOLD',style:'signature',photo:2},
 {name:'Open House Spotlight',category:'Open house',title:'OPEN HOUSE',style:'signature',photo:1},
 {name:'Luxury Collection',category:'Just listed',title:'WELCOME HOME',style:'luxury',photo:3},
 {name:'New Price Alert',category:'Price reduction',title:'NEW PRICE',style:'signature',photo:2},
 {name:'Sell With Confidence',category:'Seller leads',title:'YOUR HOME. OUR EXPERTISE.',style:'luxury',photo:0},
 {name:'Find Your Next Home',category:'Buyer leads',title:'LET’S FIND YOUR NEXT HOME',style:'signature',photo:1},
 {name:'Meta Listing Campaign',category:'Meta ads',title:'TOUR THIS HOME',style:'signature',photo:0},
 {name:'Market Snapshot',category:'Market update',title:'THE MARKET AT A GLANCE',style:'luxury',photo:3},

 {name:"Grand Entrance",category:"Just listed",title:"DISCOVER YOUR NEXT HOME",style:"gallery",photo:0},
 {name:"The Residence",category:"Just listed",title:"A HOME WORTH SEEING",style:"frame",photo:3},
 {name:"Modern Address",category:"Just listed",title:"A NEW ADDRESS",style:"minimal",photo:0},
 {name:"Sold in Style",category:"Just sold",title:"SOLD",style:"frame",photo:2},
 {name:"Keys to Home",category:"Just sold",title:"KEYS TO A NEW CHAPTER",style:"gallery",photo:3},
 {name:"Success Story",category:"Just sold",title:"A SUCCESSFUL SALE",style:"minimal",photo:1},
 {name:"Sold Spotlight",category:"Just sold",title:"SOLD WITH CONFIDENCE",style:"luxury",photo:0},
 {name:"Weekend Invitation",category:"Open house",title:"YOU ARE INVITED",style:"gallery",photo:1},
 {name:"Tour the Residence",category:"Open house",title:"TOUR THIS HOME",style:"frame",photo:0},
 {name:"Open House Modern",category:"Open house",title:"COME TAKE A LOOK",style:"minimal",photo:2},
 {name:"Value Spotlight",category:"Price reduction",title:"NEW PRICE",style:"gallery",photo:3},
 {name:"Fresh Opportunity",category:"Price reduction",title:"A FRESH OPPORTUNITY",style:"frame",photo:0},
 {name:"First Look",category:"Coming soon",title:"COMING SOON",style:"minimal",photo:0},
 {name:"The Preview",category:"Coming soon",title:"SOMETHING BEAUTIFUL IS COMING",style:"frame",photo:2},
 {name:"Sneak Peek",category:"Coming soon",title:"BE THE FIRST TO KNOW",style:"gallery",photo:3},
 {name:"Coming Soon Signature",category:"Coming soon",title:"COMING SOON",style:"signature",photo:1},
 {name:"Seller Consultation",category:"Seller leads",title:"THINKING OF SELLING?",style:"minimal",photo:0},
 {name:"Buyer Consultation",category:"Buyer leads",title:"READY TO BUY?",style:"frame",photo:1},
 {name:"Market Brief",category:"Market update",title:"YOUR LOCAL MARKET",style:"minimal",photo:3},
 {name:"Market Focus",category:"Market update",title:"MARKET IN FOCUS",style:"gallery",photo:0},
 {name:"Client Story",category:"Client testimonials",title:"CLIENT STORIES",style:"frame",photo:1},
 {name:"Client Appreciation",category:"Client testimonials",title:"THANK YOU FOR YOUR TRUST",style:"minimal",photo:2},
 {name:"Your Local Realtor",category:"Personal branding",title:"YOUR LOCAL REAL ESTATE GUIDE",style:"signature",photo:3},
 {name:"Meet Your Realtor",category:"Personal branding",title:"LET’S CONNECT",style:"gallery",photo:1},
 {name:"Seasonal Wishes",category:"Holiday greetings",title:"WARM WISHES",style:"frame",photo:2},
 {name:"New Year",category:"Holiday greetings",title:"HAPPY NEW YEAR",style:"minimal",photo:0},
 // Paid creative collection. Never reorder the existing numeric template IDs.
 {name:'Listing Lead Ad',category:'Meta ads',title:'BOOK YOUR PRIVATE TOUR',style:'paid-hero',photo:0},
 {name:'Seller Success Ad',category:'Meta ads',title:'THINKING OF SELLING?',style:'paid-panel',photo:3},
 {name:'Open House Ad',category:'Meta ads',title:'COME EXPLORE THIS HOME',style:'paid-hero',photo:1},
 {name:'New Price Ad',category:'Meta ads',title:'A NEW PRICE. A NEW OPPORTUNITY.',style:'paid-panel',photo:2},
 {name:'Buyer Inquiry Ad',category:'Meta ads',title:'FIND YOUR NEXT HOME',style:'paid-hero',photo:1},
 {name:'Home Valuation Ad',category:'Meta ads',title:'WHAT IS YOUR HOME WORTH?',style:'paid-panel',photo:0},
 ];
export const paidCreativeTypes=['Just listed','Just sold','Open house','Price reduction','Buyer leads','Seller leads'] as const;
export type PaidCreativeType=typeof paidCreativeTypes[number];
const paidTemplateNames=['Listing Lead Ad','Seller Success Ad','Open House Ad','New Price Ad','Buyer Inquiry Ad','Home Valuation Ad'];
const paidCtas=['BOOK A TOUR','REQUEST A CONSULTATION','VIEW OPEN HOUSE','LEARN MORE','FIND HOMES','REQUEST A HOME VALUATION'];
const paidCopy=[
 'Discover the property details and arrange a private showing. Contact us to learn more.',
 'Thinking of selling? Let’s discuss your plans and local market conditions.',
 'Explore this home. Contact us to confirm the open house date and time.',
 'Explore the updated asking price and property details. Contact us to arrange a showing.',
 'Ready to explore your options? Share your property preferences and let’s find a home.',
 'Curious about your home’s potential value? Request a personalized conversation about your property.'
];
export function isAdTemplate(index:number){return templates[index]?.category==='Meta ads';}
/** Older explicitly ad-labelled templates remain available; ambiguous old templates stay organic. */
export function isAdDraft(draft:Pick<Draft,'template'|'purpose'>){return draft.purpose==='ad'||(draft.purpose!=='organic'&&isAdTemplate(draft.template));}
export function paidTemplateIndex(type:PaidCreativeType){return templates.findIndex(t=>t.name===paidTemplateNames[paidCreativeTypes.indexOf(type)]);}
export function adCreativeChoices(drafts:Draft[],existingId?:string|null){return drafts.filter(d=>isAdDraft(d)||Boolean(existingId&&d._id===existingId));}
export function newAdDraft(type:PaidCreativeType):Draft{return newDraft(paidTemplateIndex(type));}
export function newDraft(template:number):Draft{
 const t=templates[template]||templates[0];
 const paid=paidTemplateNames.indexOf(t.name);
 if(isAdTemplate(template))return {purpose:'ad',template,title:t.title,caption:paidCopy[paid]||'Contact us to learn more about your real estate options.',platform:'Meta Ads',channels:[],scheduleStatus:'draft',date:'',photo:photos[t.photo],photoSource:'sample',format:'square',callToAction:paidCtas[paid]||'LEARN MORE',showAgent:true,showPrice:!(/sold|seller|valuation|buyer/i.test(t.name))};
 return {purpose:'organic',template,title:t.title,caption:'Interested in this property? Contact me for details and to book a private showing.\n\n#RealEstate #SurreyHomes',platform:'Instagram',channels:['Instagram'],scheduleStatus:'draft',date:'',photo:photos[t.photo],photoSource:'sample',format:'square',callToAction:'BOOK A SHOWING',showAgent:true,showPrice:!(t.category==='Just sold'||/just sold/i.test(t.name))};
}
/** Build a ready-to-edit post from a property owned by the signed-in agent. */
export function draftFromProperty(base:Draft, id:string, property:{address?:string;city?:string;price?:string;beds?:string;baths?:string;area?:string;agent?:string;phone?:string;email?:string;brokerage?:string;photos?:string[]}):Draft{
 const addr=[property.address,property.city].filter(Boolean).join(', ');
 const formatted=property.price&&Number(property.price)>0?'$'+Number(property.price).toLocaleString('en-CA'):'';
 return {...base,listingId:id,listingAddress:addr,listingPrice:formatted,
  beds:property.beds||'',baths:property.baths||'',propertyArea:property.area||'',
  agentName:property.agent||'',agentPhone:property.phone||'',agentEmail:property.email||'',brokerageName:property.brokerage||'',
  photo:property.photos?.[0]||photos[templates[base.template]?.photo||0],photoGallery:property.photos||[],photoSource:property.photos?.length?'property':'sample',
  caption:[base.title,addr,base.showPrice===false||templates[base.template]?.category==='Just sold'?'':formatted,'Contact '+(property.agent||'me')+' to learn more or request a showing.',isAdDraft(base)?'':(templates[base.template]?.category==='Just sold'||/just sold/i.test(templates[base.template]?.name||''))?'#RealEstate #JustSold':'#RealEstate #JustListed'].filter(Boolean).join('\n')};
}

