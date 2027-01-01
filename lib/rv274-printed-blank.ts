// Detect a printed blank from the raster already rendered by PDF.js. No OCR,
// network calls, document-specific coordinates or modification of the source.
export type LineRaster={data:Uint8ClampedArray;width:number;height:number};
export type LineBounds={x:number;y:number;w:number;h:number};
export function findPrintedBlank(raster:LineRaster,clickX:number,clickY:number,pixelsPerPoint:number):LineBounds|null{
 const {data,width,height}=raster,s=pixelsPerPoint;
 if(!Number.isFinite(s)||s<=0||width<1||height<1||data.length!==width*height*4)return null;
 const dark=(x:number,y:number)=>{const i=(y*width+x)*4;return data[i+3]>100&&data[i]*.299+data[i+1]*.587+data[i+2]*.114<155;};
 const minWidth=Math.max(8,Math.round(20*s)),gap=Math.max(1,Math.round(1.4*s));
 const candidates:{left:number;right:number;row:number;score:number}[]=[];
 // Accept a click on or just above the underline, not on unrelated body text.
 for(let y=Math.max(0,Math.floor(clickY-5*s));y<=Math.min(height-1,Math.ceil(clickY+16*s));y++){
  let start=-1,last=-1,ink=0;
  const finish=()=>{if(start<0)return;const span=last-start+1;
   if(span>=minWidth&&ink/span>=.72&&clickX>=start-2*s&&clickX<=last+2*s)candidates.push({left:start,right:last+1,row:y,score:Math.abs(y-clickY)+(y<clickY?2*s:0)});
   start=-1;last=-1;ink=0;};
  for(let x=0;x<width;x++){
   if(dark(x,y)){if(start>=0&&x-last>gap+1)finish();if(start<0)start=x;last=x;ink++;}
   else if(start>=0&&x-last>gap)finish();
  }finish();
 }
 candidates.sort((a,b)=>a.score-b.score||b.right-b.left-(a.right-a.left));
 for(const c of candidates){
  // If distinct labels appear beneath one continuous line (e.g. City / Prov /
  // Postal Code), use their starts to split the line into independently editable blanks.
  let left=c.left,right=c.right;
  const clusters:{start:number;end:number}[]=[];
  let start=-1,last=-1;
  const labelGap=Math.max(3,Math.round(13*s)),labelMin=Math.max(3,Math.round(5*s));
  const endCluster=()=>{if(start>=0&&last-start+1>=labelMin)clusters.push({start,end:last+1});start=-1;last=-1;};
  const from=Math.max(0,Math.ceil(c.row+2*s)),to=Math.min(height-1,Math.floor(c.row+11*s));
  for(let x=c.left;x<c.right;x++){
   let label=false;for(let y=from;y<=to;y++)if(dark(x,y)){label=true;break;}
   if(label){if(start>=0&&x-last>labelGap)endCluster();if(start<0)start=x;last=x;}
   else if(start>=0&&x-last>labelGap)endCluster();
  }endCluster();
  if(clusters.length>1&&clusters[0].start-c.left<=14*s){
   const boundaries=[c.left,...clusters.slice(1).map(v=>Math.max(c.left,Math.round(v.start-1*s))),c.right];
   for(let i=0;i<boundaries.length-1;i++)if(clickX>=boundaries[i]&&clickX<=boundaries[i+1]){left=boundaries[i];right=boundaries[i+1];break;}
  }
  if(right-left<minWidth)continue;
  const top=Math.max(0,Math.round(c.row-12*s)),bottom=Math.max(top,Math.round(c.row-1*s));
  if(bottom-top<5*s)continue;
  // Do not put a text input over printed content. Ignore the 2-point edge
  // where a neighboring rule may touch the blank. Adjacent rows stay untouched.
  let occupied=0,total=0;
  for(let y=top;y<bottom;y++)for(let x=Math.ceil(left+2*s);x<right-2*s;x++){total++;if(dark(x,y))occupied++;}
  if(!total||occupied/total>.055)continue;
  return {x:left,y:top,w:right-left,h:bottom-top};
 }
 return null;
}
// The page canvas may be displayed smaller than its backing raster. Translate
// the pointer and field geometry against the real canvas (including HiDPI).
export function printedBlankAt(canvas:HTMLCanvasElement,clientX:number,clientY:number,pageWidth:number):LineBounds|null{
 const rect=canvas.getBoundingClientRect();
 if(!rect.width||!rect.height||!canvas.width||!canvas.height||pageWidth<=0)return null;
 const x=(clientX-rect.left)/rect.width*canvas.width,y=(clientY-rect.top)/rect.height*canvas.height,s=canvas.width/pageWidth;
 if(x<0||y<0||x>=canvas.width||y>=canvas.height)return null;
 const top=Math.max(0,Math.floor(y-20*s)),bottom=Math.min(canvas.height,Math.ceil(y+30*s));
 try{
  const image=canvas.getContext('2d')?.getImageData(0,top,canvas.width,bottom-top);
  if(!image)return null;
  const blank=findPrintedBlank(image,x,y-top,s);if(!blank)return null;
  return {x:blank.x/canvas.width,y:(blank.y+top)/canvas.height,w:blank.w/canvas.width,h:blank.h/canvas.height};
 }catch{return null;}
}
export function fieldsOverlap(a:LineBounds,b:LineBounds):boolean{
 const w=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x);
 const h=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);
 return w>Math.min(a.w,b.w)*.12&&h>Math.min(a.h,b.h)*.2;
}
