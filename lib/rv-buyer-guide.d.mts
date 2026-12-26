export type BuyerGuideChapter={title:string;intro:string;items:[string,string][]};
export const buyerGuideSections:BuyerGuideChapter[];
export const guideSources:string[][];
export function validateBuyerGuide(v:unknown):BuyerGuideChapter[];
export function createBuyerGuidePdf(opts?:{brokerage?:string;agentName?:string;agentEmail?:string;agentPhone?:string;logo?:Uint8Array;logoMime?:string;sections?:BuyerGuideChapter[];sample?:boolean}):Promise<Buffer>;
