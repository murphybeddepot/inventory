const ORIGIN='https://mbd-label-stamper.murphybeddepot.workers.dev';
export function bindPartGesture(node,{tap,remake,delay=550}){
  let timer,start,held=false,moved=false;
  const cancel=()=>{clearTimeout(timer);timer=null;};
  node.addEventListener('pointerdown',event=>{
    if(event.button!==undefined&&event.button!==0)return;
    cancel();held=false;moved=false;start=[event.clientX,event.clientY];
    timer=setTimeout(()=>{if(node.isConnected===false)return;held=true;remake();},delay);
  });
  node.addEventListener('pointermove',event=>{if(start&&Math.hypot(event.clientX-start[0],event.clientY-start[1])>10){moved=true;cancel();}});
  for(const name of ['pointerup','pointercancel','pointerleave'])node.addEventListener(name,cancel);
  node.addEventListener('click',event=>{cancel();if(held||moved){held=false;moved=false;event.preventDefault();return;}tap();});
  node.addEventListener('contextmenu',event=>{event.preventDefault();cancel();if(!held){held=true;remake();}});
  node.addEventListener('keydown',event=>{
    if(event.key==='Enter'||event.key===' '){event.preventDefault();tap();}
    else if(event.key==='r'||event.key==='R'||event.key==='F10'&&event.shiftKey){event.preventDefault();remake();}
  });
}

// Explicit per-part operations, never whole-screen replacement. Offline changes
// retain their command IDs and expected versions across reloads.
export function createShopProgressClient({lookup,value,job,digest,onChange,onStatus,initialPlaced=[],
  storage=globalThis.localStorage,request=globalThis.fetch,token=()=>({device_token:storage.getItem('production_device_token')||'',stacking_secret:storage.getItem('mbd_stacking_device')||''})}){
  const selector={lookup,value,job,digest},cacheKey='mbd_shared_stack:'+JSON.stringify(selector);
  let state=null,pending=[],stopped=false,busy=false,timer,seeded=false;
  try{const saved=JSON.parse(storage.getItem(cacheKey)||'null');state=saved?.state?.context?.parts&&saved.state.entries?saved.state:null;pending=Array.isArray(saved?.pending)?saved.pending:[];}catch{}
  const persist=()=>{try{storage.setItem(cacheKey,JSON.stringify({state,pending}));}catch{}};
  const project=()=>{
    if(!state)return;
    const entries=structuredClone(state.entries);
    for(const command of pending){const row=entries[command.part]||{};entries[command.part]={...row,[command.action==='placed'?'placed':'remake']:command.value,...(command.action==='remake'&&command.value?{placed:false,phase:'requested'}:{})};}
    onChange?.({...state,entries,pending:pending.length});
  };
  const apply=next=>{
    if(stopped)return;
    if(state?.scope&&state.scope!==next.scope){pending=[];onStatus?.('The production revision changed. Showing progress for the current parts.');}
    if(!state||state.scope!==next.scope||next.revision>=state.revision)state=next;
    persist();project();
  };
  async function call(body){
    const response=await request(ORIGIN+'/production/stacking-progress',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...selector,...body}),signal:AbortSignal.timeout(15000)});
    const result=await response.json();if(!response.ok){const error=Error(result.error||'Could not sync progress.');error.details=result;error.status=response.status;throw error;}return result;
  }
  async function flush(){
    if(busy||!state||stopped)return;busy=true;
    try{
      while(pending.length&&!stopped){
        const command=pending[0];
        try{const next=await call({scope:state.scope,command,...token()});pending.shift();apply(next);}
        catch(error){
          if(error.details?.conflict){const id=command.part;pending=pending.filter(c=>c.part!==id);apply(error.details.state);onStatus?.(error.message);continue;}
          if(error.details?.revisionChanged){pending=[];persist();await refresh();onStatus?.(error.message);break;}
          onStatus?.(error.details?.needsSetup?'Saved on this screen — connect shop sync to share these changes.':'Offline — '+pending.length+' change(s) saved on this screen and waiting to sync.',{needsSetup:!!error.details?.needsSetup});break;
        }
      }
      if(!pending.length)onStatus?.('Synced · updates appear on other screens within 5 seconds.');
    }finally{busy=false;persist();project();}
  }
  async function refresh(){
    if(stopped)return;
    try{
      const next=await call({});apply(next);
      // Preserve this operator's existing marks for the exact released recipe
      // when shared tracking is first introduced. Other screens merge per part.
      if(!seeded){seeded=true;if(!pending.length)for(const part of initialPlaced)if(!Object.hasOwn(next.entries,part)&&next.context.parts.some(p=>p.key===part))set(part,'placed',true,false);}
      await flush();if(!pending.length)onStatus?.('Synced · updates appear on other screens within 5 seconds.');
    }catch(error){onStatus?.(error.status&&error.status!==503?error.message:pending.length?'Offline — '+pending.length+' change(s) waiting to sync.':'Offline — showing the last saved progress.');}
  }
  function set(part,action,value,send=true){
    if(!state){onStatus?.('Connecting progress. Try that part again in a moment.');return false;}
    const current=state.entries[part]||{version:0,placed:false,remake:false};
    const field=action==='placed'?'placed':'remake',last=pending.filter(c=>c.part===part&&c.action===action).at(-1);
    if((last?last.value:!!current[field])===value)return false;
    const expectedVersion=current.version+pending.filter(c=>c.part===part).length;
    pending.push({id:crypto.randomUUID(),part,action,value,expectedVersion});persist();project();if(send)void flush();return true;
  }
  const poll=async()=>{await refresh();if(!stopped)timer=setTimeout(poll,5000);};
  return {start(){project();return poll();},refresh,set,flush,getState:()=>state,stop(){stopped=true;clearTimeout(timer);}};
}
