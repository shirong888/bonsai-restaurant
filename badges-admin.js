(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const el=(tag,cls="",text="")=>{
    const node=document.createElement(tag);node.className=cls;node.textContent=text;return node;
  };
  const B=window.BonsaiMenuBadges;
  let owner=false,generation=0,loading=false,saving=0,editors=[];
  const fields=[
    ["bonsai_badge_popular","Beliebt"],
    ["bonsai_badge_new","Neu"],
    ["bonsai_badge_bestseller","Bestseller"]
  ];
  function message(text,error=false,id="status-message"){
    $(id).textContent=text;$(id).className=error?"error-text":"success-text";
  }
  function same(a,b){
    return a.bonsai_badge_rank===b.bonsai_badge_rank&&fields.every(([key])=>a[key]===b[key]);
  }
  function loginView(){
    generation++;owner=false;loading=false;saving=0;editors=[];
    $("dashboard").hidden=true;$("login-section").hidden=false;$("startup-message").hidden=true;
    $("badge-list").replaceChildren();$("badge-search").value="";$("badge-empty").hidden=true;
    $("refresh").disabled=false;message("");
  }
  async function checkOwner(){
    const {data,error}=await db.auth.getUser();
    if(error||!data?.user){loginView();return;}
    const allowed=await db.from("owner_accounts").select("user_id").eq("user_id",data.user.id).maybeSingle();
    if(allowed.error||!allowed.data){
      await db.auth.signOut();loginView();message("Kein Inhaberzugang vorhanden.",true,"login-message");return;
    }
    generation++;owner=true;$("login-section").hidden=true;$("dashboard").hidden=false;$("startup-message").hidden=true;
    await load();
  }
  $("login-form").addEventListener("submit",async e=>{
    e.preventDefault();const button=e.currentTarget.querySelector("button");button.disabled=true;
    try{
      const {error}=await db.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});
      if(error)throw error;
      $("password").value="";await checkOwner();
    }catch(error){message("Anmeldung fehlgeschlagen.",true,"login-message");}
    finally{button.disabled=false;}
  });
  $("logout").onclick=async()=>{
    if(saving||loading)return;
    try{const {error}=await db.auth.signOut();if(error)throw error;loginView();message("Abgemeldet.",false,"login-message");}
    catch(error){message("Abmeldung fehlgeschlagen.",true);}
  };
  function updateButtons(){
    $("refresh").disabled=loading||saving>0;
    $("logout").disabled=loading||saving>0;
  }
  function filter(){
    const search=$("badge-search").value.trim().toLocaleLowerCase("de");
    let count=0;
    for(const editor of editors){
      const matches=editor.search.includes(search);
      editor.card.hidden=!matches;if(matches)count++;
    }
    $("badge-empty").hidden=count>0;
  }
  $("badge-search").addEventListener("input",filter);
  $("refresh").onclick=()=>{
    if(editors.some(e=>e.dirty())&&!confirm("Nicht gespeicherte Änderungen verwerfen?"))return;
    load();
  };
  async function load(){
    if(!owner||loading||saving)return;
    const current=generation;loading=true;updateButtons();message("Gerichte werden geladen …");
    try{
      const items=[];
      // Page through the catalog, including unavailable items visible to the owner.
      for(let offset=0;;offset+=200){
        const {data,error}=await db.from("menu_items")
          .select("id,name,category,available,bonsai_badge_rank,bonsai_badge_popular,bonsai_badge_new,bonsai_badge_bestseller")
          .order("id",{ascending:true}).range(offset,offset+199);
        if(error)throw error;
        if(!owner||current!==generation)return;
        items.push(...(data||[]));
        if(!data||data.length<200)break;
      }
      $("badge-list").replaceChildren();editors=items.map(makeEditor);
      for(const editor of editors)$("badge-list").append(editor.card);
      filter();message(items.length+" Gerichte geladen.");
    }catch(error){
      if(owner&&current===generation){
        message("Menü-Markierungen konnten nicht geladen werden: "+(error.message||"Unbekannter Fehler")+". Bitte prüfen, ob setup-menu-badges.sql ausgeführt wurde.",true);
      }
    }finally{
      if(owner&&current===generation){loading=false;updateButtons();}
    }
  }
  function makeEditor(item){
    let saved=B.normalize(item),busy=false;
    const card=el("article","order-card badge-editor-card");
    card.append(el("h3","",item.name),el("p","badge-item-meta",(item.category||"Ohne Kategorie")+(item.available?" · Verfügbar":" · Nicht verfügbar")));
    const preview=el("div","badge-preview");
    const form=el("form","badge-form");
    const rankLabel=el("label","badge-rank-label","Rang");
    const rank=el("select");rank.setAttribute("aria-label","Rang für "+item.name);
    for(const [key,label] of [["","Kein Rang"],["1","#1"],["2","#2"],["3","#3"]]){
      const option=el("option","",label);option.value=key;rank.append(option);
    }
    rankLabel.append(rank);
    const options=el("div","badge-options");
    const boxes={};
    for(const [key,label] of fields){
      const wrapper=el("label","badge-checkbox");
      const box=el("input");box.type="checkbox";boxes[key]=box;
      wrapper.append(box,el("span","",label));options.append(wrapper);
    }
    const actions=el("div","badge-actions");
    const clear=el("button","secondary","Alle entfernen");clear.type="button";
    const save=el("button","primary","Speichern");save.type="submit";
    actions.append(clear,save);
    const status=el("p","badge-save-status");status.setAttribute("role","status");
    form.append(rankLabel,options,actions,status);card.append(preview,form);
    function values(){
      return {bonsai_badge_rank:rank.value?Number(rank.value):null,
        ...Object.fromEntries(fields.map(([key])=>[key,boxes[key].checked]))};
    }
    function setForm(value){
      rank.value=value.bonsai_badge_rank===null?"":String(value.bonsai_badge_rank);
      for(const [key] of fields)boxes[key].checked=value[key];
      render();
    }
    function dirty(){return !same(saved,values());}
    function render(){
      const badges=B.render(values());
      preview.replaceChildren(badges.hidden?el("p","badge-item-meta","Keine Markierung"):badges);
      rank.disabled=busy;
      for(const box of Object.values(boxes))box.disabled=busy;
      clear.disabled=busy;
      save.disabled=busy||!dirty();
    }
    function change(){status.textContent=dirty()?"Nicht gespeichert.":"";status.className="badge-save-status";render();}
    rank.addEventListener("change",change);
    for(const box of Object.values(boxes))box.addEventListener("change",change);
    clear.onclick=()=>{
      if(busy)return;
      setForm(B.normalize({}));change();
    };
    form.addEventListener("submit",async e=>{
      e.preventDefault();
      if(busy||!owner||loading||!dirty())return;
      const current=generation;
      const v=values();busy=true;saving++;render();updateButtons();
      status.textContent="Wird gespeichert …";status.className="badge-save-status";
      try{
        const {data,error}=await db.rpc("bonsai_set_menu_badges",{
          p_item_id:String(item.id),p_rank:v.bonsai_badge_rank,
          p_popular:v.bonsai_badge_popular,p_new:v.bonsai_badge_new,
          p_bestseller:v.bonsai_badge_bestseller
        });
        if(!owner||current!==generation)return;
        if(error||!data?.ok)throw error||new Error(data?.message||"Speichern fehlgeschlagen.");
        saved=v;status.textContent="Gespeichert ✓";status.className="badge-save-status success-text";
      }catch(error){
        if(owner&&current===generation){status.textContent=error.message||"Speichern fehlgeschlagen.";status.className="badge-save-status error-text";}
      }finally{
        if(owner&&current===generation){busy=false;saving--;render();updateButtons();}
      }
    });
    setForm(saved);
    return {card,dirty,search:((item.name||"")+" "+(item.category||"")).toLocaleLowerCase("de")};
  }
  checkOwner().catch(()=>{loginView();message("Verbindung fehlgeschlagen. Bitte erneut versuchen.",true,"login-message");});
})();
