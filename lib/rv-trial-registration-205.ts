// Registration sends contact details only. No card, expiry, CVC or payment tokens are accepted.
export type TrialRegistrationProfile={fullName:string;phone:string;brokerageName:string;officeAddress:string};
const clean=(v:unknown,max:number)=>typeof v==='string'&&v.trim().length<=max&&!/[\x00-\x1f\x7f]/.test(v)?v.trim():null;
export function trialRegistrationProfile(body:unknown,plan:unknown):TrialRegistrationProfile|null{
 if(!body||typeof body!=='object'||Array.isArray(body)||!['agent','brokerage'].includes(String(plan)))return null;
 const b=body as Record<string,unknown>;
 if(Object.keys(b).some(k=>!['email','plan','interval','acknowledged','fullName','phone','brokerageName','officeAddress'].includes(k)))return null;
 const fullName=clean(b.fullName,150),phone=clean(b.phone,50),brokerageName=clean(b.brokerageName,100),officeAddress=clean(b.officeAddress,300);
 if(!fullName||!phone||!/^\+?[0-9(). -]+$/.test(phone)||!/^\d{7,15}$/.test(phone.replace(/\D/g,''))||brokerageName===null||officeAddress===null)return null;
 if(plan==='brokerage'&&!brokerageName||plan==='agent'&&(brokerageName||officeAddress))return null;
 return {fullName,phone,brokerageName,officeAddress};
}
