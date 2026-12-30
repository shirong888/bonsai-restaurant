(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const el=(tag,cls="",text="")=>{
    const node=document.createElement(tag);node.className=cls;node.textContent=text;return node;
  };
  let owner=false,busy=false,generation=0,quotes=[];
  function notify(message,error=false,id="status-message"){
    $(id).textContent=message;
    $(id).className=error?"error-text":"success-text";
  }
  function mapsUrl(raw){
    try{
      const u=new URL(raw);
      if(u.protocol!=="https:"||u.username||u.password||u.port)return null;
      const host=u.hostname;
      if(["google.com","www.google.com","google.de","www.google.de"].includes(host)&&
         (u.pathname==="/maps"||u.pathname.startsWith("/maps/")))return u.href;
      if(["maps.google.com","maps.google.de","maps.app.goo.gl"].includes(host))return u.href;
      if(host==="goo.gl"&&u.pathname.startsWith("/maps/"))return u.href;
      return null;
    }catch(_){return null;}
  }
  function berlinDate(){
    const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
    const p=t=>parts.find(x=>x.type===t).value;
    return p("year")+"-"+p("month")+"-"+p("day");
  }
  function setBusy(state){
    busy=state;
    for(const id of ["save-settings","save-quote","cancel-quote","refresh"])$(id).disabled=state;
    for(const b of $("review-list").querySelectorAll("button"))b.disabled=state;
  }
  function resetQuote(){
    $("quote-form").reset();
    $("quote-id").value="";$("quote-form-title").textContent="Ausgewählte Rezension hinzufügen";
  }
  function loginView(){
    generation++;owner=false;busy=false;quotes=[];
    $("dashboard").hidden=true;$("login-section").hidden=false;$("startup-message").hidden=true;
    $("review-list").replaceChildren();$("review-settings-form").reset();resetQuote();
    notify("");
  }
  async function checkOwner(){
    const {data,error}=await db.auth.getUser();
    if(error||!data?.user){loginView();return;}
    const allowed=await db.from("owner_accounts").select("user_id").eq("user_id",data.user.id).maybeSingle();
    if(allowed.error||!allowed.data){
      await db.auth.signOut();loginView();notify("Kein Inhaberzugang vorhanden.",true,"login-message");return;
    }
    generation++;owner=true;$("login-section").hidden=true;$("dashboard").hidden=false;$("startup-message").hidden=true;
    $("checked-on").max=berlinDate();
    await action(async current=>{await loadSettings(current);await loadQuotes(current);});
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
  async function loadSettings(current){
    const {data,error}=await db.from("bonsai_review_settings").select("*").eq("id",1).single();
    if(error)throw error;
    if(!owner||current!==generation)return;
    $("overall-rating").value=data.rating??"";
    $("overall-count").value=data.rating_count??"";
    $("checked-on").value=data.checked_on??"";
    $("maps-url").value=data.maps_url??"";
    $("reviews-enabled").checked=data.enabled;
  }
  async function loadQuotes(current){
    const {data,error}=await db.from("bonsai_review_quotes").select("*").order("sort_order").order("id").limit(100);
    if(error)throw error;
    if(!owner||current!==generation)return;
    quotes=data||[];renderQuotes();
  }
  $("review-settings-form").addEventListener("submit",e=>{
    e.preventDefault();
    action(async current=>{
      const enabled=$("reviews-enabled").checked;
      const rating=$("overall-rating").value===""?null:Number($("overall-rating").value);
      const count=$("overall-count").value===""?null:Number($("overall-count").value);
      const date=$("checked-on").value||null;
      const url=$("maps-url").value.trim();
      const maps=url?mapsUrl(url):null;
      if((rating!==null&&(!Number.isFinite(rating)||rating<1||rating>5||Math.abs(rating*10-Math.round(rating*10))>1e-8))
        ||(count!==null&&(!Number.isInteger(count)||count<1||count>2147483647))
        ||(date&&date>berlinDate())||(url&&!maps))throw new Error("Bitte gültige Google-Maps-Daten und ein nicht zukünftiges Prüfdatum eingeben.");
      if(enabled&&(rating===null||count===null||!date||!maps))throw new Error("Vor der Veröffentlichung Gesamtbewertung, Anzahl, Prüfdatum und Google-Maps-Link ausfüllen.");
      const {error}=await db.from("bonsai_review_settings").update({
        enabled,rating,rating_count:count,checked_on:date,maps_url:maps
      }).eq("id",1).select("id").single();
      if(error)throw error;
      if(owner&&current===generation)notify("Bewertung gespeichert."+(enabled?" Auf der Homepage sichtbar.":" Bewertungsbereich ausgeblendet."));
    });
  });
  $("quote-form").addEventListener("submit",e=>{
    e.preventDefault();
    action(async current=>{
      const id=$("quote-id").value;
      const row={
        author:$("quote-author").value.trim(),
        stars:Number($("quote-stars").value),
        quote_text:$("quote-text").value.trim(),
        source_url:mapsUrl($("quote-url").value.trim()),
        sort_order:Number($("quote-order").value),
        permission_confirmed:$("quote-permission").checked,
        published:$("quote-published").checked
      };
      if(!row.author||row.author.length>80||!row.quote_text||row.quote_text.length>500||
        ![4,5].includes(row.stars)||!row.source_url||!Number.isInteger(row.sort_order)||row.sort_order<0||row.sort_order>999||!row.permission_confirmed)
        throw new Error("Bitte das erlaubte Originalzitat, die Urheberangabe und einen gültigen Google-Maps-Link vollständig angeben.");
      const table=db.from("bonsai_review_quotes");
      const result=id?await table.update(row).eq("id",id).select("id").single():await table.insert(row).select("id").single();
      if(result.error)throw result.error;
      if(owner&&current===generation){resetQuote();await loadQuotes(current);notify("Rezension gespeichert.");}
    });
  });
  $("cancel-quote").onclick=resetQuote;
  $("refresh").onclick=()=>action(current=>loadQuotes(current));
  function edit(row){
    if(!owner||busy)return;
    $("quote-id").value=String(row.id);
    $("quote-author").value=row.author;
    $("quote-text").value=row.quote_text;
    $("quote-stars").value=String(row.stars);
    $("quote-url").value=row.source_url;
    $("quote-order").value=String(row.sort_order);
    $("quote-permission").checked=row.permission_confirmed;
    $("quote-published").checked=row.published;
    $("quote-form-title").textContent="Rezension bearbeiten";
    $("quote-form-title").scrollIntoView({block:"start",behavior:"smooth"});
  }
  function renderQuotes(){
    const list=$("review-list");list.replaceChildren();
    if(!quotes.length){list.append(el("p","","Noch keine Rezensionen hinzugefügt."));return;}
    for(const row of quotes){
      const entry=el("article","order-entry");
      entry.append(el("h4","",row.author),el("div","summary",row.stars+" von 5 Sternen · "+(row.published?"Veröffentlicht":"Entwurf")),
        el("blockquote","",row.quote_text),el("div","meta","Reihenfolge: "+row.sort_order));
      const actions=el("div","actions");
      const editButton=el("button","secondary","Bearbeiten");editButton.type="button";editButton.onclick=()=>edit(row);
      const removeButton=el("button","danger","Löschen");removeButton.type="button";
      removeButton.onclick=()=>{
        if(!confirm("Diese Rezension aus dem Bewertungsbereich entfernen?"))return;
        action(async current=>{
          const {error}=await db.from("bonsai_review_quotes").delete().eq("id",row.id).select("id").single();
          if(error)throw error;
          if(owner&&current===generation){resetQuote();await loadQuotes(current);notify("Rezension gelöscht.");}
        });
      };
      actions.append(editButton,removeButton);entry.append(actions);list.append(entry);
    }
  }
  if(typeof db==="undefined"){loginView();notify("Supabase konnte nicht geladen werden.",true,"login-message");return;}
  checkOwner().catch(error=>{loginView();notify("Verbindung fehlgeschlagen.",true,"login-message");});
})();
