import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PDFDocument} from 'pdf-lib';
import {findPrintedBlank,printedBlankAt,fieldsOverlap} from '../lib/rv274-printed-blank.ts';
import {newFillBox,addFillBoxes} from '../lib/rv273-smart-template.ts';
function raster(scale=1){
 const width=320*scale,height=140*scale,data=new Uint8ClampedArray(width*height*4).fill(255);
 function ink(x,y,w,h=1){for(let j=y*scale;j<(y+h)*scale;j++)for(let i=x*scale;i<(x+w)*scale;i++){const o=(j*width+i)*4;data[o]=data[o+1]=data[o+2]=0;}}
 return {width,height,data,ink};
}
test('click on or above a printed line finds its field at both regular and high DPI',()=>{
 for(const s of [1,2]){
  const img=raster(s);img.ink(20,40,200);
  for(const y of [35,40,43]){
   const b=findPrintedBlank(img,100*s,y*s,s);assert.ok(b);assert.equal(b.x,20*s);assert.equal(b.w,200*s);assert.ok(b.y+b.h<=40*s);assert.ok(b.h>=10*s);
  }
  assert.equal(findPrintedBlank(img,250*s,40*s,s),null);
  assert.equal(findPrintedBlank(img,100*s,75*s,s),null);
 }
});
test('a shared line with separated labels beneath it produces independent blanks',()=>{
 const img=raster();img.ink(20,40,240);img.ink(21,44,25,5);img.ink(116,44,22,5);img.ink(200,44,26,5);
 const first=findPrintedBlank(img,40,40,1),second=findPrintedBlank(img,140,40,1),third=findPrintedBlank(img,230,40,1);
 assert.ok(first&&second&&third);assert.equal(first.x,20);assert.equal(first.x+first.w,second.x);assert.equal(second.x+second.w,third.x);assert.equal(third.x+third.w,260);
 assert.equal(fieldsOverlap(first,second),false);
});
test('reject empty pixels, short strokes and printed content above rules; accept dashed underlines',()=>{
 const img=raster();img.ink(20,40,10);assert.equal(findPrintedBlank(img,25,40,1),null);
 img.ink(20,80,150);img.ink(28,71,140,6);assert.equal(findPrintedBlank(img,100,80,1),null);
 for(let x=20;x<200;x+=10)img.ink(x,120,9);
 assert.ok(findPrintedBlank(img,100,120,1));
});
test('canvas backing-raster geometry scales exactly to a real editable PDF field',async()=>{
 const img=raster(2);img.ink(20,40,200);
 const canvas={width:img.width,height:img.height,getBoundingClientRect:()=>({left:10,top:20,width:320,height:140}),getContext:()=>({getImageData:(_x,y,w,h)=>({width:w,height:h,data:img.data.slice(y*w*4,(y+h)*w*4)})})};
 const b=printedBlankAt(canvas,110,60,320);assert.ok(b);assert.equal(b.x,20/320);assert.equal(b.w,200/320);
 const pdf=await PDFDocument.create();pdf.addPage([320,140]);
 const box={...newFillBox('Text field',1,b.x,b.y,[0,0,320,140]),...b,auto:true,value:'Sample Seller'};
 const saved=await PDFDocument.load(await addFillBoxes(await pdf.save(),[box]));
 const f=saved.getForm().getTextField(box.name);assert.equal(f.getText(),'Sample Seller');
 const rect=f.acroField.getWidgets()[0].getRectangle();assert.equal(rect.x,20);assert.equal(rect.width,200);assert.ok(rect.y>=100);
});
test('the default editor directly detects lines and maintains permission, overlap and template protections',()=>{
 const ed=readFileSync(new URL('../app/smart-form-editor-122.tsx',import.meta.url),'utf8');
 assert.match(ed,/\[tool,setTool\]=useState\(""\)/);assert.match(ed,/if\(!tool\)/);assert.match(ed,/printedBlankAt\(canvas,e.clientX,e.clientY/);
 assert.match(ed,/!canvas\|\|!canAdd\|\|!pageView.current/);
 assert.match(ed,/fieldsOverlap\(w,blank\)/);assert.match(ed,/autoFocus=\{b.auto===true\}/);
 assert.match(ed,/picked&&allowed&&!b.auto/);assert.match(ed,/background:'var\(--bg,/);
 assert.doesNotMatch(ed,/#eef2ed|#e2ebe0|#f8faf7|#dce5dc/);
});

