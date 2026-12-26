export type BuyerGuideChapter={title:string;intro:string;items:[string,string][]};
export type GuideBranding={headshot:boolean;agentLogo:boolean;brokerageLogo:boolean};
export const buyerGuideSections:BuyerGuideChapter[];
export const guideSources:string[][];
export const defaultGuideBranding:GuideBranding;
export function validateGuideBranding(v:unknown):GuideBranding;
export function validateBuyerGuide(v:unknown):BuyerGuideChapter[];
export function createBuyerGuidePdf(opts?:{brokerage?:string;agentName?:string;agentEmail?:string;agentPhone?:string;logo?:Uint8Array;logoMime?:string;agentLogo?:Uint8Array;agentLogoMime?:string;headshot?:Uint8Array;headshotMime?:string;branding?:GuideBranding;sections?:BuyerGuideChapter[];sample?:boolean}):Promise<Buffer>;
