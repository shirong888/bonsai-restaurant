(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const el=(tag,cls="",text="")=>{
    const node=document.createElement(tag);node.className=cls;node.textContent=text;return node;
  };
  const dateFormat=new Intl.DateTimeFormat("de-DE",{dateStyle:"medium",timeStyle:"short",timeZone:"Europe/Berlin"});
  let owner=false,busy=false,loading=false,timer=null,generation=0;
  function notify(text,error=false,id="status-message"){
    $(id).textContent=text;$(id).className=error?"error-text":"success-text";
  }
  function loginView() {
    generation++;owner=false;busy=false;loading=false;clearInterval(timer);
    $("dashboard").hidden=true;$("login-section").hidden=false;
    $("startup-message").hidden=true;
    $("reservation-list").replaceChildren();
    $("config-status").textContent="";$("enabled").checked=false;
    $("enabled").disabled=true;$("save-config").disabled=true;
    notify("");
  }
  async function checkOwner(){
    const {data,error}=await db.auth.getUser();
    if(error||!data?.user){loginView();return;}
    const allowed=await db.from("owner_accounts").select("user_id").eq("user_id",data.user.id).maybeSingle();
    if(allowed.error||!allowed.data){
      await db.auth.signOut();
      loginView();notify("Kein Inhaberzugang vorhanden.",true,"login-message");return;
    }
    generation++;owner=true;$("login-section").hidden=true;$("dashboard").hidden=false;
    $("startup-message").hidden=true;
    await loadConfig();await refresh();
    clearInterval(timer);if(owner)timer=setInterval(()=>{if(!document.hidden)refresh()},8000);
  }
  async function loadConfig(){
    const current=generation;
    const {data,error}=await db.from("bonsai_reservation_config").select("enabled").eq("id",1).single();
    if(!owner||current!==generation)return;
    if(error){notify("Freigabe konnte nicht geladen werden: "+error.message,true);return;}
    $("enabled").checked=data.enabled;
    $("enabled").disabled=false;$("save-config").disabled=false;
    $("config-status").textContent=data.enabled?"Testreservierungen sind aktiv.":"Testreservierungen sind deaktiviert.";
  }
  async function rpc(name,args){
    if(!owner)throw new Error("Nicht angemeldet.");
    const {data,error}=await db.rpc(name,args);
    if(error)throw error;
    if(!data?.ok)throw new Error(data?.message||"Aktion fehlgeschlagen.");
    return data;
  }
  $("login-form").addEventListener("submit",async e=>{
    e.preventDefault();const button=e.currentTarget.querySelector("button");button.disabled=true;
    try{
      const {error}=await db.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});
      if(error)throw error;
      $("password").value="";await checkOwner();
    }catch(error){console.error(error);notify("Anmeldung fehlgeschlagen.",true,"login-message");}
    finally{button.disabled=false;}
  });
  $("logout").onclick=async()=>{
    try{
      const {error}=await db.auth.signOut();if(error)throw error;
      loginView();notify("Abgemeldet.",false,"login-message");
    }catch(error){notify("Abmeldung fehlgeschlagen.",true);}
  };
  async function action(work) {
    if(!owner||busy)return;
    busy=true;const current=generation;
    try{await work(current);}
    catch(error){if(owner&&current===generation)notify(error.message||"Aktion fehlgeschlagen.",true);}
    finally{if(current===generation){busy=false;await refresh();}}
  }
  $("config-form").addEventListener("submit",e=>{
    e.preventDefault();
    action(async current=>{
      $("save-config").disabled=true;
      try{
        await rpc("bonsai_set_reservation_enabled",{p_enabled:$("enabled").checked});
        if(owner&&current===generation){await loadConfig();notify("Reservierungsfreigabe gespeichert.");}
      }finally{if(owner&&current===generation)$("save-config").disabled=false;}
    });
  });
  $("refresh").onclick=refresh;
  async function refresh(){
    if(!owner||busy||loading)return;
    loading=true;const current=generation;
    try{
      const {data,error}=await db.from("bonsai_reservations")
        .select("id,test_name,reservation_date,reservation_time,guests,status,created_at")
        .order("id",{ascending:false}).limit(100);
      if(!owner||current!==generation)return;
      if(error)throw error;
      render(data||[]);
    }catch(error){if(owner&&current===generation)notify("Aktualisierung fehlgeschlagen: "+error.message,true);}
    finally{if(current===generation)loading=false;}
  }
  function render(rows){
    const list=$("reservation-list");list.replaceChildren();
    if(!rows.length){list.append(el("p","","Noch keine Testreservierungen."));return;}
    const labels={pending:"Wartet auf Freigabe",accepted:"Angenommen (Test)",declined:"Abgelehnt (Test)"};
    for(const row of rows){
      const entry=el("article","order-entry "+(row.status==="pending"?"pending":""));
      const day=row.reservation_date.split("-").reverse().join(".");
      entry.append(el("h4","","Testanfrage #"+row.id),
        el("div","summary",labels[row.status]||row.status),
        el("p","","Testname: "+(row.test_name||"Testkunde")),
        el("p","",day+" · "+row.reservation_time.slice(0,5)+" Uhr · "+row.guests+" "+(row.guests===1?"Person":"Personen")),
        el("div","meta","Eingegangen: "+dateFormat.format(new Date(row.created_at))));
      if(row.status==="pending"){
        const actions=el("div","actions");
        for(const [newStatus,label,cls] of [["accepted","Annehmen","primary"],["declined","Ablehnen","danger"]]){
          const button=el("button",cls,label);button.type="button";button.onclick=()=>{
            action(async current=>{
              await rpc("bonsai_set_reservation_status",{p_id:row.id,p_status:newStatus});
              if(owner&&current===generation)notify("Testanfrage #"+row.id+" aktualisiert.");
            });
          };actions.append(button);
        }
        entry.append(actions);
      }
      list.append(entry);
    }
  }
  if(typeof db==="undefined"){loginView();notify("Supabase konnte nicht geladen werden.",true,"login-message");return;}
  checkOwner().catch(error=>{console.error(error);loginView();notify("Verbindung fehlgeschlagen.",true,"login-message");});
})();
