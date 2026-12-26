export type CampaignStep={enabled:boolean;day:number;subject:string;body:string};
export const defaultSteps:CampaignStep[];
export const stepTitles:string[];
export function validateCampaignSteps(v:unknown):CampaignStep[];
export function renderCampaignText(step:CampaignStep,event:{address?:string;agent_name?:string;brokerage_name?:string},visitor:{visitor_name?:string}):{subject:string;text:string;first:string};
export function nextCampaignStep(steps:CampaignStep[],current:number,startedAt:string,now?:number):{next_step:number;due_at:string}|null;
