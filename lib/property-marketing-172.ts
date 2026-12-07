import type {Draft} from './designs';
export type MarketingKind='listed'|'sold'|'open'|'price';
export function marketingDraft(d:Draft,kind:MarketingKind,openTime=''):Draft {
 const data={listed:{title:'JUST LISTED',template:13,cta:'BOOK A SHOWING',tag:'#JustListed'},sold:{title:'JUST SOLD',template:14,cta:'THINKING OF SELLING?',tag:'#JustSold'},open:{title:'OPEN HOUSE',template:15,cta:'COME VISIT',tag:'#OpenHouse'},price:{title:'NEW PRICE',template:17,cta:'BOOK A SHOWING',tag:'#PriceImprovement'}}[kind];
 if(kind==='open'&&!openTime.trim())throw new Error('Enter the confirmed open house date, hours and time zone.');
 if(!d.listingAddress?.trim())throw new Error('Enter the property address first.');
 const showPrice=kind!=='sold'&&d.showPrice!==false;
 const contact=[d.agentName,d.brokerageName,d.agentPhone,d.agentEmail].filter(Boolean).join(' · ');
 const facts=[d.beds&&`${d.beds} beds`,d.baths&&`${d.baths} baths`,d.propertyArea&&`${d.propertyArea} sq ft`].filter(Boolean).join(' · ');
 const action=kind==='sold'?'Thinking of selling? Contact me to discuss your next move.':kind==='open'?'Contact me for open house details.':'Contact me for details or to arrange a showing.';
 const caption=[data.title,d.listingAddress,kind==='open'?openTime.trim():'',showPrice?d.listingPrice:'',kind==='sold'?'':facts,action,contact,`#RealEstate ${data.tag}`].filter(Boolean).join('\n');
 return {...d,template:data.template,title:data.title,callToAction:data.cta,subheading:kind==='open'?openTime.trim():'',showPrice,caption,date:'',scheduleStatus:'draft'};
}
