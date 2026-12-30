/** Agent-controlled, public-facing marketing identity. Private billing details stay in office_agents. */
export const AGENT_MEDIA_BUCKET='realvolt-agent-brand-public';
export type AgentMarketingProfile={
 full_name:string; professional_title:string; biography:string; public_email:string; public_phone:string;
 license_number:string; website_url:string; headshot_path:string; logo_path:string;
};
export const emptyAgentMarketingProfile:AgentMarketingProfile={
 full_name:'',professional_title:'REALTOR®',biography:'',public_email:'',public_phone:'',
 license_number:'',website_url:'',headshot_path:'',logo_path:''
};
export function agentMediaUrl(supabaseUrl:string,path:string):string{
 if(!path||!supabaseUrl)return '';
 return `${supabaseUrl.replace(/\/$/,'')}/storage/v1/object/public/${AGENT_MEDIA_BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`;
}
export function safeWebsite(url:string):boolean{
 if(!url.trim())return true;
 try{const parsed=new URL(url.trim());return ['https:','http:'].includes(parsed.protocol)}catch{return false}
}

/** Normalize user-entered website addresses, without accepting non-web links. */
export function normalizeAgentWebsite(input:string):string|null{
 const value=input.trim();
 if(!value)return '';
 if(/[\s\\\u0000-\u001F\u007F]/u.test(value)||/^[/?#]/.test(value))return null;
 const explicit=/^https?:\/\//i.test(value);
 if(explicit&&!/^https?:\/\/[^/?#]/i.test(value))return null;
 if(!explicit&&/^[a-z][a-z\d+.-]*:\/\//i.test(value))return null;
 const candidate=explicit?value:'https://'+value;
 if(candidate.length>300)return null;
 try{
  const parsed=new URL(candidate);
  if(!['https:','http:'].includes(parsed.protocol)||parsed.username||parsed.password)return null;
  // A bare name is not a public website; accept fully qualified domain names
  // and explicit IP/localhost URLs already supported by the profile form.
  const host=parsed.hostname.replace(/\.$/,'');
  const domain=host.includes('.')&&host.split('.').every(label=>/^[a-z\d](?:[a-z\d-]*[a-z\d])?$/i.test(label));
  if(!domain&&!(explicit&&(host==='localhost'||/^\[[0-9a-f:.]+\]$/i.test(host))))return null;
  return candidate;
 }catch{return null}
}

