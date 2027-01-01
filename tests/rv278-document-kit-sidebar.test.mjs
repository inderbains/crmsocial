import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const editor=read('app/smart-form-editor-122.tsx'),css=read('app/smart-form-editor-274.css');
test('ordinary Document Kit starts in native fill mode, not manual field placement',()=>{
 assert.match(editor,/\[tool,setTool\]=useState\(""/);
 assert.match(editor,/\[source,setSource\]=useState\(''\)/);
 assert.match(editor,/if\(!tool\)/);
 assert.doesNotMatch(editor,/Click to fill PDF|>Click to fill</);
 assert.match(editor,/printedBlankAt\(canvas,e.clientX,e.clientY/);
});
test('advanced tools are collapsed, restore direct editing when closed, and remain accessible',()=>{
 assert.match(editor,/\[advancedEditing,setAdvancedEditing\]=useState\(false\)/);
 assert.match(editor,/aria-expanded=\{advancedEditing\} aria-controls="rv-kit-advanced-editing"/);
 assert.match(editor,/hidden=\{!advancedEditing\}/);
 assert.match(editor,/if\(advancedEditing\)\{setSource\(''\);if\(isFillTool\(tool\)\)setTool\(''\);\}/);
 assert.match(css,/\.rv-kit-advanced-fields\[hidden\]\s*\{\s*display:\s*none/);
 const panel=editor.slice(editor.indexOf('id="rv-kit-advanced-editing"'),editor.indexOf('<hr/><strong>Page navigation'));
 assert.match(panel,/Link transaction detail/);assert.match(panel,/FILL_TOOLS\.map/);
});
test('signing and save actions remain visible, placement can be cancelled, and template admin retains mapping controls',()=>{
 const sidebar=editor.slice(editor.indexOf('<strong>Documents</strong>'),editor.indexOf('aria-label="Continuous PDF editor"'));
 const signing=sidebar.indexOf('<strong>Signing tools</strong>'),advanced=sidebar.indexOf('Advanced editing');
 assert.ok(signing>=0&&sidebar.indexOf('Save draft')>signing&&sidebar.indexOf('Save draft')<advanced);
 assert.ok(sidebar.indexOf('Send for Signature')>signing&&sidebar.indexOf('Send for Signature')<advanced);
 assert.match(sidebar,/Cancel placement/);
 assert.match(sidebar,/\{templateMode&&<>\s*<hr\/><strong>Fillable fields/);
 assert.match(sidebar,/Select \/ map fields/);
 assert.match(sidebar,/Save & Publish Template/);
 assert.match(editor,/Download current PDF/);
});
