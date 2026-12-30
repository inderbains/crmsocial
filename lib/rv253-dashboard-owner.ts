/**
 * Keep a single live, interactive dashboard panel in each workspace.
 * React owns the elements; never remove or reparent its nodes. If stale
 * copies survive a commit, hide/inert them while keeping the claimed node.
 */
type Ownership={roots:Set<HTMLElement>;observer:MutationObserver};
const owners=new WeakMap<HTMLElement,Ownership>();
const selector='[data-rv-dashboard-panel]';
function reconcile(scope:HTMLElement,roots:Set<HTMLElement>){
 const current=Array.from(roots).filter(node=>scope.contains(node)).at(-1);
 for(const node of scope.querySelectorAll<HTMLElement>(selector)){
  const active=node===current;
  if(node.hidden===active)node.hidden=!active;
  if(node.inert===active)node.inert=!active;
  if(node.hasAttribute('data-rv-dashboard-active')!==active)node.toggleAttribute('data-rv-dashboard-active',active);
 }
}
export function claimDashboardPanel(root:HTMLElement){
 const scope=root.closest<HTMLElement>('[data-rv-workspace-home]')||root.closest<HTMLElement>('[data-rv-dashboard-slot]')||root.parentElement;
 if(!scope){root.setAttribute('data-rv-dashboard-active','');return()=>root.removeAttribute('data-rv-dashboard-active')}
 let ownership=owners.get(scope);
 if(!ownership){
  const roots=new Set<HTMLElement>();
  // Child-list only: React state/attribute changes do not trigger a loop.
  const observer=new MutationObserver(()=>reconcile(scope,roots));
  ownership={roots,observer};owners.set(scope,ownership);
  observer.observe(scope,{childList:true,subtree:true});
 }
 ownership.roots.add(root);reconcile(scope,ownership.roots);
 return ()=>{
  ownership.roots.delete(root);
  root.removeAttribute('data-rv-dashboard-active');root.hidden=true;root.inert=true;
  reconcile(scope,ownership.roots);
  if(!ownership.roots.size){ownership.observer.disconnect();owners.delete(scope)}
 };
}
