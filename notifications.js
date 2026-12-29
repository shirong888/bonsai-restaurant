(() => {
  "use strict";
  const dashboard=document.getElementById("dashboard");
  if(!dashboard||document.getElementById("bonsai-notifications")||typeof db==="undefined")return;

  const el=(tag,cls="",text="")=>{
    const node=document.createElement(tag);node.className=cls;node.textContent=text;return node;
  };
  const panel=el("section","bonsai-notifications");
  panel.id="bonsai-notifications";panel.setAttribute("aria-label","Benachrichtigungen");
  panel.hidden=true;
  const header=el("div","bn-header");
  header.append(el("h3","","Benachrichtigungen"));
  const soundButton=el("button","bn-sound","🔔 Ton aktivieren");
  soundButton.type="button";soundButton.setAttribute("aria-pressed","false");
  header.append(soundButton);panel.append(header);
  const counters=el("div","bn-counters");
  const groups=[
    {key:"orders",table:"bonsai_orders",label:"Offene Bestellungen heute",href:"orders.html"},
    {key:"reservations",table:"bonsai_reservations",label:"Offene Reservierungen heute",href:"reservations.html"}
  ];
  for(const g of groups){
    const link=el("a","bn-counter");
    link.href=g.href;
    const caption=el("span","",g.label);
    g.badge=el("span","bn-badge","–");
    link.append(caption,g.badge);counters.append(link);
  }
  panel.append(counters);
  const info=el("p","bn-info","Live-Status wird geladen …");
  info.setAttribute("role","status");panel.append(info);
  const position=dashboard.querySelector(".admin-navigation")||dashboard.querySelector(".dashboard-title")||dashboard.querySelector(".dashboard-header");
  if(position)position.after(panel);else dashboard.prepend(panel);

  const soundKey="bonsai-sound-mode-v2";
  function readSoundPreference(){
    try{return localStorage.getItem(soundKey)!=="off";}catch(_){return true;}
  }
  let active=false,ownerId=null,generation=0,loading=false,soundOn=readSoundPreference(),context=null;
  const queued=new Map();
  function audioReady(){return context?.state==="running";}
  function soundStatus(){
    if(!soundOn)return "Live · Ton deaktiviert";
    return audioReady()?"Live · Ton aktiviert":"Live · Ton eingeschaltet – einmal klicken, um Audio freizuschalten.";
  }
  function saveSoundPreference(){
    try{localStorage.setItem(soundKey,soundOn?"on":"off");}catch(_){}
  }
  const seen={orders:null,reservations:null};
  let counterDay=null;
  // Keep the text stable when the values have not changed.
  function setText(node,value){if(node.textContent!==value)node.textContent=value}
  function showCount(group,count){
    setText(group.badge,String(count));
    group.badge.classList.toggle("bn-new",Number(count)>0);
  }
  function soundUI(){
    setText(soundButton,!soundOn?"🔔 Ton aktivieren":audioReady()?"🔕 Ton ausschalten":"🔔 Ton freischalten");
    soundButton.setAttribute("aria-pressed",String(soundOn));
  }
  function playAlert(){
    if(!context||context.state!=="running")return false;
    // A short, original synthesized notification beep; no audio file needed.
    for(const offset of [0,.19]){
      const osc=context.createOscillator(),gain=context.createGain();
      const t=context.currentTime+offset;
      osc.type="sine";osc.frequency.setValueAtTime(740,t);
      gain.gain.setValueAtTime(0,t);
      gain.gain.linearRampToValueAtTime(.08,t+.018);
      gain.gain.exponentialRampToValueAtTime(.001,t+.15);
      gain.gain.linearRampToValueAtTime(0,t+.17);
      osc.connect(gain);gain.connect(context.destination);
      osc.start(t);osc.stop(t+.18);
      osc.onended=()=>{osc.disconnect();gain.disconnect();};
    }
    return true;
  }
  // The preference defaults to ON. Browser autoplay rules may require a gesture.
  // Never beep before an owner is signed in, or just because the page was opened.
  function requestAudio(test=false){
    if(!soundOn)return;
    try{
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(!Audio)throw new Error("AudioContext unavailable");
      if(!context||context.state==="closed")context=new Audio();
      const ctx=context;
      const ready=()=>{
        if(ctx!==context||!soundOn||ctx.state!=="running")return;
        soundUI();
        if(active&&ownerId){
          setText(info,soundStatus());
          if(test)playAlert();
          dispatchQueued();
        }
      };
      if(ctx.state==="running")ready();
      else Promise.resolve(ctx.resume()).then(ready).catch(()=>{
        if(ctx===context&&active&&ownerId)setText(info,soundStatus());
      });
    }catch(error){
      if(active&&ownerId)setText(info,"Ton eingeschaltet · Audio ist in diesem Browser nicht verfügbar.");
    }
  }
  // Logging in, clicking, or pressing a key may unlock the browser audio context.
  // Do not interfere with the sound button itself: it controls mute/enable.
  function unlockOnInteraction(event){
    if(soundOn&&!audioReady()&&event.target!==soundButton&&
       (active||event.target?.closest?.("#login-form")))requestAudio();
  }
  document.addEventListener("click",unlockOnInteraction,true);
  document.addEventListener("keydown",unlockOnInteraction,true);
  soundButton.addEventListener("click",()=>{
    if(!active||!ownerId)return;
    if(soundOn&&audioReady()){
      soundOn=false;queued.clear();saveSoundPreference();soundUI();
      setText(info,soundStatus());
      return;
    }
    soundOn=true;saveSoundPreference();soundUI();setText(info,soundStatus());requestAudio(true);
  });
  window.addEventListener("storage",event=>{
    if(event.key!==soundKey)return;
    soundOn=readSoundPreference();
    if(!soundOn)queued.clear();
    soundUI();if(active&&ownerId){setText(info,soundStatus());if(soundOn)requestAudio();}
  });
  soundUI();
  const timeout=async(promise,ms)=>{
    let timer;try{
      return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error("timeout")),ms)})]);
    }finally{clearTimeout(timer);}
  };
  function hide(){
    generation++;active=false;ownerId=null;loading=false;queued.clear();
    panel.hidden=true;seen.orders=null;seen.reservations=null;
    for(const g of groups)showCount(g,"–");
    soundButton.disabled=true;soundUI();
    if(context&&context.state!=="closed"){const previous=context;context=null;previous.close().catch(()=>{});}
  }
  function show(){
    if(active)return;
    generation++;active=true;ownerId=null;loading=false;panel.hidden=true;queued.clear();soundOn=readSoundPreference();soundUI();
    seen.orders=null;seen.reservations=null;soundButton.disabled=true;
    refresh();
  }
  function sync(){
    if(dashboard.hidden){if(active)hide();}else show();
  }
  // Prevent a duplicate beep from two owner pages opened on the same origin.
  async function ring(events,current,user){
    if(!soundOn||!events.length||!active||generation!==current||user!==ownerId)return;
    const claim=()=>{
      if(!soundOn||!active||generation!==current||user!==ownerId)return;
      if(!context||context.state!=="running"){
        soundUI();setText(info,soundStatus());
        return;
      }
      const newEvents=events.filter(event=>{
        try{
          const key="bonsai-alert-v1:"+user+":"+event.key;
          const previous=localStorage.getItem(key);
          if(previous!==null&&BigInt(previous)>=event.id)return false;
          localStorage.setItem(key,event.id.toString());
        }catch(_){}
        return true;
      });
      if(newEvents.length)playAlert();
      for(const event of events){
        if(queued.get(event.key)?.id===event.id)queued.delete(event.key);
      }
    };
    if(typeof navigator.locks?.request==="function"){
      await navigator.locks.request("bonsai-notification-"+user,claim);
    }else claim();
  }
  function dispatchQueued(){
    if(!soundOn||!ownerId||!active||!audioReady())return;
    ring([...queued.values()],generation,ownerId).catch(()=>{});
  }
  async function refresh(){
    if(!active||dashboard.hidden||loading)return;
    loading=true;const current=generation;
    try{
      if(!ownerId){
        const {data,error}=await timeout(db.auth.getUser(),12000);
        if(!active||current!==generation)return;
        if(error||!data?.user)return;
        const membership=await timeout(db.from("owner_accounts").select("user_id").eq("user_id",data.user.id).maybeSingle(),12000);
        if(!active||current!==generation)return;
        if(membership.error||!membership.data)return;
        ownerId=data.user.id;panel.hidden=false;soundButton.disabled=false;soundUI();requestAudio();
      }
      const user=ownerId;
      // Exact count of pending records, only the newest pending ID is needed.
      const day=BonsaiDaily.today();
      if(counterDay!==day.date){counterDay=day.date;for(const g of groups)showCount(g,"–");}
      const results=await Promise.allSettled(groups.map(g=>timeout(
        BonsaiDaily.filterToday(db.from(g.table).select("id",{count:"exact"}).eq("status","pending"),day)
          .order("id",{ascending:false}).limit(1),12000)));
      if(!active||current!==generation||user!==ownerId)return;
      if(BonsaiDaily.today().date!==day.date)return;
      const events=[];let failed=false;
      for(let i=0;i<groups.length;i++){
        const g=groups[i],result=results[i];
        if(result.status!=="fulfilled"||result.value.error||result.value.count===null||result.value.count===undefined){failed=true;continue;}
        const newest=result.value.data?.[0]?.id;
        showCount(g,result.value.count);
        const id=newest==null?0n:BigInt(String(newest));
        // Existing backlog is displayed but does not produce a sound on entry.
        if(seen[g.key]!==null&&id>seen[g.key])events.push({key:g.key,id});
        if(seen[g.key]===null||id>seen[g.key])seen[g.key]=id;
        // A queued alert that is no longer pending must not play later.
        if(queued.has(g.key)&&id<queued.get(g.key).id)queued.delete(g.key);
      }
      if(soundOn)for(const event of events)queued.set(event.key,event);
      if(failed)setText(info,"Ein Zähler ist momentan nicht abrufbar · letzter bekannter Stand.");
      else setText(info,soundStatus());
      dispatchQueued();
    }catch(error){
      if(active&&current===generation){
        panel.hidden=!ownerId;
        if(ownerId)setText(info,"Verbindung momentan nicht verfügbar · letzter bekannter Stand.");
      }
    }finally{if(current===generation)loading=false;}
  }
  // Observe the existing application's login/logout UI without changing its code.
  const observer=new MutationObserver(sync);
  observer.observe(dashboard,{attributes:true,attributeFilter:["hidden"]});
  setInterval(()=>{sync();refresh();},5000);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden){sync();refresh();}});
  sync();
})();
