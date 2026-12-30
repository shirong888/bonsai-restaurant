(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const el=(tag,cls="",content="")=>{
    const node=document.createElement(tag);node.className=cls;node.textContent=content;return node;
  };
  const money=new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"});
  const decimal=new Intl.NumberFormat("de-DE",{maximumFractionDigits:2});
  const validCode=/^[A-Z0-9][A-Z0-9_-]{2,31}$/;
  let owner=false,busy=false,generation=0,rows=[],editing=null;
  function notify(message,error=false,id="status-message"){
    $(id).textContent=message;$(id).className=error?"error-text":"success-text";
  }
  function berlinDate(){
    const a=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
    const p=t=>a.find(x=>x.type===t).value;
    return p("year")+"-"+p("month")+"-"+p("day");
  }
  function displayDate(date){return date.split("-").reverse().join(".");}
  function syncFields(){
    const timed=$("validity").value==="period",coupon=$("discount-kind").value==="coupon";
    $("value-label").textContent=coupon?"Rabatt (%)":"Rabattbetrag (€)";
    $("discount-value").max=coupon?"100":"1000";
    $("date-fields").hidden=!timed;
    for(const id of ["starts-on","ends-on"]){$(id).disabled=!timed;$(id).required=timed;}
    $("ends-on").min=$("starts-on").value;
    $("admin-discount-code").readOnly=!!editing;
    $("generate-code").disabled=busy||!!editing;
  }
  function reset(){
    editing=null;$("discount-form").reset();
    $("discount-form-title").textContent="Neuen Code erstellen";syncFields();
  }
  function setBusy(state){
    busy=state;
    for(const id of ["save-discount","reset-discount","refresh"])$(id).disabled=state;
    for(const button of $("discount-list").querySelectorAll("button"))button.disabled=state;
    syncFields();
  }
  function loginView(){
    generation++;owner=false;busy=false;rows=[];
    $("dashboard").hidden=true;$("login-section").hidden=false;$("startup-message").hidden=true;
    $("discount-list").replaceChildren();reset();setBusy(false);notify("");
  }
  async function checkOwner(){
    const {data,error}=await db.auth.getUser();
    if(error||!data?.user){loginView();return;}
    const allowed=await db.from("owner_accounts").select("user_id").eq("user_id",data.user.id).maybeSingle();
    if(allowed.error||!allowed.data){
      await db.auth.signOut();loginView();notify("Kein Inhaberzugang vorhanden.",true,"login-message");return;
    }
    generation++;owner=true;$("login-section").hidden=true;$("dashboard").hidden=false;$("startup-message").hidden=true;
    await action(load);
  }
  async function action(work){
    if(!owner||busy)return;
    const current=generation;setBusy(true);
    try{await work(current);}
    catch(error){if(owner&&current===generation)notify(error.message||"Aktion fehlgeschlagen.",true);}
    finally{if(owner&&current===generation)setBusy(false);}
  }
  $("login-form").addEventListener("submit",async e=>{
    e.preventDefault();const button=e.currentTarget.querySelector("button");button.disabled=true;
    try{
      const {error}=await db.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});
      if(error)throw error;
      $("password").value="";await checkOwner();
    }catch(error){notify("Anmeldung fehlgeschlagen.",true,"login-message");}
    finally{button.disabled=false;}
  });
  $("logout").onclick=async()=>{
    try{const {error}=await db.auth.signOut();if(error)throw error;loginView();notify("Abgemeldet.",false,"login-message");}
    catch(error){notify("Abmeldung fehlgeschlagen.",true);}
  };
  async function load(current){
    const {data,error}=await db.from("bonsai_discounts").select("code,kind,value,starts_on,ends_on,enabled,max_uses,used_count,created_at").order("created_at",{ascending:false}).limit(100);
    if(error)throw error;
    if(!owner||current!==generation)return;
    rows=data||[];render();
  }
  $("discount-kind").onchange=syncFields;$("validity").onchange=syncFields;$("starts-on").onchange=syncFields;
  $("admin-discount-code").addEventListener("input",e=>{e.target.value=e.target.value.toUpperCase();});
  $("generate-code").onclick=()=>{
    if(editing||busy)return;
    const bytes=crypto.getRandomValues(new Uint8Array(8));
    $("admin-discount-code").value="BONSAI-"+Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("").toUpperCase();
  };
  $("reset-discount").onclick=reset;
  $("refresh").onclick=()=>action(load);
  $("discount-form").addEventListener("submit",e=>{
    e.preventDefault();
    action(async current=>{
      const code=$("admin-discount-code").value.trim().toUpperCase();
      const kind=$("discount-kind").value,value=Number($("discount-value").value);
      const timed=$("validity").value==="period";
      const starts_on=timed?$("starts-on").value:null,ends_on=timed?$("ends-on").value:null;
      const max_uses=$("max-uses").value===""?null:Number($("max-uses").value);
      const enabled=$("discount-enabled").checked;
      if(!validCode.test(code))throw new Error("Code: 3–32 Zeichen (A–Z, 0–9, Bindestrich, Unterstrich).");
      if(!["voucher","coupon"].includes(kind)||!Number.isFinite(value)||value<0.01||value>(kind==="coupon"?100:1000)||Math.abs(value*100-Math.round(value*100))>1e-8)
        throw new Error("Bitte einen gültigen Rabattbetrag eingeben.");
      if(timed&&(!starts_on||!ends_on||starts_on>ends_on))throw new Error("Bitte einen gültigen Zeitraum eingeben.");
      if(max_uses!==null&&(!Number.isInteger(max_uses)||max_uses<1||max_uses>1000000))throw new Error("Bitte eine gültige Einlösungsgrenze eingeben.");
      const row={kind,value,starts_on,ends_on,max_uses,enabled};
      const table=db.from("bonsai_discounts");
      const result=editing?await table.update(row).eq("code",editing).select("code").single():await table.insert({code,...row}).select("code").single();
      if(result.error){
        if(result.error.code==="23505")throw new Error("Dieser Code existiert bereits.");
        throw result.error;
      }
      if(owner&&current===generation){reset();await load(current);notify("Code gespeichert.");}
    });
  });
  function edit(row){
    if(!owner||busy)return;
    editing=row.code;
    $("admin-discount-code").value=row.code;$("discount-kind").value=row.kind;
    $("discount-value").value=String(row.value);
    $("validity").value=row.starts_on?"period":"permanent";
    $("starts-on").value=row.starts_on||"";$("ends-on").value=row.ends_on||"";
    $("max-uses").value=row.max_uses??"";$("discount-enabled").checked=row.enabled;
    $("discount-form-title").textContent="Code bearbeiten";syncFields();
    $("discount-form-title").scrollIntoView({block:"start",behavior:"smooth"});
  }
  function state(row){
    const day=berlinDate();
    if(!row.enabled)return "Deaktiviert";
    if(row.starts_on&&day<row.starts_on)return "Geplant";
    if(row.ends_on&&day>row.ends_on)return "Abgelaufen";
    if(row.max_uses!==null&&row.used_count>=row.max_uses)return "Ausgeschöpft";
    return "Aktiv";
  }
  function render(){
    const list=$("discount-list");list.replaceChildren();
    if(!rows.length){list.append(el("p","","Noch keine Codes erstellt."));return;}
    for(const row of rows){
      const card=el("article","order-card");
      const headline=el("h4","discount-code-label",row.code);
      const amount=row.kind==="voucher"?money.format(Number(row.value))+" Rabatt":decimal.format(Number(row.value))+" % Rabatt";
      const validity=row.starts_on?displayDate(row.starts_on)+" – "+displayDate(row.ends_on):"Dauerhaft gültig";
      const usage="Einlösungen: "+row.used_count+" / "+(row.max_uses??"unbegrenzt");
      card.append(headline,el("p","",amount+" · "+state(row)),el("p","",validity),el("p","",usage));
      const buttons=el("div","actions");
      const editButton=el("button","secondary","Bearbeiten");editButton.type="button";editButton.onclick=()=>edit(row);
      const toggle=el("button","secondary",row.enabled?"Deaktivieren":"Aktivieren");toggle.type="button";
      toggle.onclick=()=>action(async current=>{
        const {error}=await db.from("bonsai_discounts").update({enabled:!row.enabled}).eq("code",row.code).select("code").single();
        if(error)throw error;
        if(owner&&current===generation){if(editing===row.code)reset();await load(current);notify("Status gespeichert.");}
      });
      editButton.disabled=toggle.disabled=busy;buttons.append(editButton,toggle);card.append(buttons);list.append(card);
    }
    if(rows.length===100)list.append(el("p","","Die 100 zuletzt erstellten Codes werden angezeigt."));
  }
  syncFields();
  checkOwner().catch(()=>{loginView();notify("Verbindung fehlgeschlagen. Bitte erneut versuchen.",true,"login-message");});
})();
