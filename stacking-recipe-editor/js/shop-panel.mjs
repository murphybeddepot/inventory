import {createShopProgressClient,bindPartGesture} from './shop-progress.mjs?v=4.69';
const el=(tag,text,attrs={})=>{const node=document.createElement(tag);if(text)node.textContent=text;for(const[k,v]of Object.entries(attrs))node.setAttribute(k,v);return node;};
export function mountShopProgress({lookup,value,recipe,initialPlaced,onEntries,onNotice,onSetup}){
  if(!document.getElementById('shop-progress-style')){
    const style=el('style',`#shop-syncbar{display:flex;align-items:center;gap:8px;padding:6px 12px;background:var(--panel);flex-wrap:wrap;font-size:12px;flex-shrink:0}#shop-syncbar button,#shop-panel button{background:var(--panel2);color:var(--ink);border:1px solid var(--line2);border-radius:7px;padding:9px;font:inherit;min-height:40px;cursor:pointer}#shop-panel{background:var(--bg);color:var(--ink);border:1px solid var(--line2);border-radius:12px;width:min(820px,95vw);max-height:86dvh;padding:18px}#shop-panel::backdrop{background:#0009}#shop-panel header{padding:0 0 10px;display:flex;gap:8px}#shop-panel h2{margin:0;flex:1;font-size:20px}#shop-panel h3{font-size:16px;margin:18px 0 8px}#shop-panel select{padding:8px;font:inherit;background:var(--panel2);color:var(--ink)}#shop-panel .shop-row{display:flex;align-items:center;gap:10px;border-bottom:1px solid var(--line2);padding:10px 0}#shop-panel .shop-row span{flex:1}#shop-panel small{display:block;color:var(--ink3);margin-top:3px}#shop-panel a{color:var(--accent);display:inline-block;padding:7px 0}#shop-panel .shop-remakes{padding:10px;background:var(--panel);margin:10px 0;border-radius:8px}.part-shape{touch-action:manipulation}.part-shape.remake-requested{stroke:#e4a22e!important;stroke-width:3!important}`);
    style.id='shop-progress-style';document.head.append(style);
  }
  const bar=el('div','',{id:'shop-syncbar'}),open=el('button','Missing parts / remakes',{type:'button'}),status=el('span','Connecting shared progress…',{'role':'status','aria-live':'polite'}),setup=el('button','Connect shop sync',{type:'button'});
  setup.hidden=true;setup.onclick=()=>onSetup?.(()=>client.refresh());bar.append(open,status,setup);
  document.querySelector('.progressbar').after(bar);
  const panel=el('dialog','',{id:'shop-panel'}),header=el('header'),title=el('h2',recipe.job+' · Parts'),close=el('button','Close',{type:'button'});
  header.append(title,close);const filter=el('select','',{'aria-label':'Parts to show'});for(const[value,text]of [['missing','Still missing'],['all','All parts']])filter.append(el('option',text,{value}));
  const hint=el('p','Tap a part when it is in place. Hold a part to request a remake. Progress is shared across screens.'),draft=el('section','',{class:'shop-remakes'}),rows=el('section');
  const router=el('a','Router PC: open this shared missing-parts view',{target:'_blank',rel:'noopener'});const routerURL=new URL(location.href);routerURL.searchParams.set('missing','1');router.href=routerURL;
  panel.append(header,filter,hint,router,draft,rows);document.body.append(panel);close.onclick=()=>panel.close();
  let state,holding=false,releaseTimer,deferredMarks;
  let shownMarks=JSON.stringify([...initialPlaced].sort());
  const applyMarks=marks=>{const signature=JSON.stringify([...marks].sort());if(signature===shownMarks)return;shownMarks=signature;onEntries(marks);};
  const release=()=>{clearTimeout(releaseTimer);releaseTimer=setTimeout(()=>{holding=false;if(deferredMarks){const marks=deferredMarks;deferredMarks=null;applyMarks(marks);}},150);};
  window.addEventListener('pointerup',release);window.addEventListener('pointercancel',release);
  function requestRemake(key){
    const part=state?.context.parts.find(p=>p.key===key);
    if(!part?.qr){onNotice?.('This part has no unique original label. Choose its exact part in SquareCrafter.');return;}
    if(state.entries[key]?.remake){onNotice?.('This part is already on the remake list.');return;}
    if(client.set(key,'remake',true))onNotice?.(part.label+' added to '+recipe.job+' remakes. Preparing its sheet…');
  }
  function render(){
    if(!state)return;
    const inventory=state.context.parts,missing=inventory.filter(p=>!state.entries[p.key]?.placed),remakes=inventory.filter(p=>state.entries[p.key]?.remake);
    open.textContent='Still missing '+missing.length+' · Remakes '+remakes.length;
    if(!panel.open)return;
    rows.replaceChildren();const groups=new Map();
    for(const part of filter.value==='all'?inventory:missing){const name=part.sheet?'Original sheet '+part.sheet:'Other / original sheet unavailable';if(!groups.has(name))groups.set(name,[]);groups.get(name).push(part);}
    for(const[name,parts]of [...groups].sort(([a],[b])=>a.localeCompare(b,'en',{numeric:true}))){rows.append(el('h3',name));for(const part of parts){
      const entry=state.entries[part.key]||{},row=el('div','',{class:'shop-row'}),label=el('span',part.label),details=el('small','Layer '+part.layer+' · '+(entry.placed?'In place':'Not accounted for'));
      if(entry.remake)details.textContent+=' · '+({'code-saved':'Code saved',queued:'Code queued',requested:'Remake requested'}[entry.phase]||'Remake requested');
      label.append(details);row.append(label);
      const mark=el('button',entry.placed?'Mark missing':'In place',{type:'button'});mark.onclick=()=>client.set(part.key,'placed',!entry.placed);row.append(mark);
      if(part.qr&&!entry.remake){const button=el('button','Remake',{type:'button'});button.onclick=()=>requestRemake(part.key);row.append(button);}
      else if(entry.remake&&!['queued','code-saved'].includes(entry.phase)){const button=el('button','Remove remake',{type:'button'});button.onclick=()=>client.set(part.key,'remake',false);row.append(button);}
      rows.append(row);
    }}
    if(!groups.size)rows.append(el('p','Every part is accounted for.'));
    draft.replaceChildren(el('strong','Remake sheets'));
    const current=state.draft;
    if(!remakes.length)draft.append(el('p','Hold a part in the layer drawing, or tap Remake here, to start the job’s list.'));
    else if(!current?.sheets?.length)draft.append(el('p',current?.message||'Preparing original part files and optimizing the sheet…'));
    else for(const sheet of current.sheets){const a=el('a','Open remake sheet '+sheet.id+' · '+sheet.parts.reduce((n,p)=>n+Number(p.quantity),0)+' part(s) · '+(sheet.plan?.material||sheet.parts[0]?.material||''),{target:'_blank',rel:'noopener'});
      a.href='https://mbd-label-stamper.murphybeddepot.workers.dev/squarecrafter/?'+new URLSearchParams({shop_remake:state.scope,sheet:sheet.id});draft.append(a,el('br'));
      if(sheet.error)draft.append(el('small',sheet.error+' Adjust the blank in SquareCrafter.'));
    }
  }
  open.onclick=()=>{panel.showModal();render();};filter.onchange=render;
  const client=createShopProgressClient({lookup,value,job:recipe.job,digest:recipe.digest,initialPlaced,
    onChange(next){state=next;const marks=new Set(Object.entries(next.entries).filter(([,row])=>row.placed).map(([key])=>key));
      if(holding)deferredMarks=marks;else applyMarks(marks);
      for(const node of document.querySelectorAll('[data-progress-key]'))node.classList.toggle('remake-requested',!!next.entries[node.getAttribute('data-progress-key')]?.remake);
      render();},
    onStatus(text,details){status.textContent=text;setup.hidden=!details?.needsSetup;}});
  void client.start().then(()=>{if(new URLSearchParams(location.search).get('missing')==='1'){panel.showModal();render();}});
  return {set:client.set,refresh:client.refresh,reset(){for(const part of state?.context.parts||[])if(state.entries[part.key]?.placed)client.set(part.key,'placed',false);},
    bind(node,key){node.setAttribute('data-progress-key',key);node.classList.toggle('remake-requested',!!state?.entries[key]?.remake);
      node.addEventListener('pointerdown',()=>{holding=true;clearTimeout(releaseTimer);});
      bindPartGesture(node,{tap:()=>client.set(key,'placed',!state?.entries[key]?.placed),remake:()=>requestRemake(key)});},
    stop(){client.stop();clearTimeout(releaseTimer);window.removeEventListener('pointerup',release);window.removeEventListener('pointercancel',release);panel.close();panel.remove();bar.remove();}};
}
