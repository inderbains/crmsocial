import type {SignField} from './signvolt';

export const mobileSigningMedia='(max-width: 760px), (hover: none) and (pointer: coarse) and (max-width: 1024px)';
export const minSigningZoom=100,maxSigningZoom=200,signingZoomStep=25;
export function signingFieldOrder(fields:readonly SignField[]):SignField[]{
 return [...fields].sort((a,b)=>a.page-b.page||a.y-b.y||a.x-b.x||a.id.localeCompare(b.id));
}
export function nextSigningField(fields:readonly SignField[],isComplete:(field:SignField)=>boolean,afterId?:string):SignField|undefined{
 const ordered=signingFieldOrder(fields),index=afterId?ordered.findIndex(f=>f.id===afterId):-1;
 const candidates=index<0?ordered:[...ordered.slice(index+1),...ordered.slice(0,index+1)];
 return candidates.find(f=>f.required&&!isComplete(f));
}
export function zoomForSigningField(field:SignField,viewerWidth:number):number{
 if(!Number.isFinite(viewerWidth)||viewerWidth<=0||!Number.isFinite(field.w)||field.w<=0)return minSigningZoom;
 return Math.min(maxSigningZoom,Math.max(minSigningZoom,Math.ceil(44/(field.w*viewerWidth)*100/signingZoomStep)*signingZoomStep));
}
