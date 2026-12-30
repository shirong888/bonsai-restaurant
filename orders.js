const $=id=>document.getElementById(id);
const money=new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"});
const dateFormat=new Intl.DateTimeFormat("de-DE",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Berlin"});
let isOwner=false,busy=false,loading=false,timer=null;
let viewRevision=0,refreshAgain=false,lastQueryKey="";
const orderView=$("order-view");
function orderQuery(view,day){
  let query=db.from("bonsai_orders").select("*");
  if(view==="today")query=BonsaiDaily.filterToday(query,day);
  if(view==="open")query=query.in("status",["pending","accepted","served"]);
  return query.order("id",{ascending:false}).limit(100);
}
function orderHint(view,day){
  return view==="today"
    ?"Heute eingegangen · "+day.label+" · Automatischer Tageswechsel um 00:00 Uhr (Dresden)."
    :view==="open"?"Alle offenen Testbestellungen, auch von früheren Tagen (max. 100).":"Verlauf · Neueste 100 gespeicherte Testbestellungen.";
}
orderView.value="today";
orderView.addEventListener("change",()=>{
  viewRevision++;$("order-list").replaceChildren();
  $("order-view-hint").textContent=orderHint(orderView.value,BonsaiDaily.today());
  refreshOrders();
});
document.addEventListener("visibilitychange",()=>{if(!document.hidden)refreshOrders();});

function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n}
function notify(text,error=false,id="status-message"){$(id).textContent=text;$(id).className=error?"error-text":"success-text"}
function loginView(){isOwner=false;clearInterval(timer);$("dashboard").hidden=true;$("login-section").hidden=false}
async function checkOwner(){
  const {data:{user},error}=await db.auth.getUser();
  if(error||!user){loginView();return false}
  const owner=await db.from("owner_accounts").select("user_id").eq("user_id",user.id).maybeSingle();
  if(owner.error||!owner.data){await db.auth.signOut();loginView();notify("Kein Inhaberzugang vorhanden.",true,"login-message");return false}
  isOwner=true;$("login-section").hidden=true;$("dashboard").hidden=false;
  await loadConfig();await refreshOrders();clearInterval(timer);
  timer=setInterval(()=>{if(!document.hidden&&!busy)refreshOrders()},8000);
  return true;
}
$("login-form").addEventListener("submit",async e=>{
  e.preventDefault();const button=e.currentTarget.querySelector("button");button.disabled=true;
  try{
    const {error}=await db.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});
    if(error)throw error;
    $("password").value="";await checkOwner();
  }catch(error){console.error(error);notify("Anmeldung fehlgeschlagen.",true,"login-message")}
  finally{button.disabled=false}
});
$("logout").onclick=async()=>{const {error}=await db.auth.signOut();if(error){notify("Abmeldung fehlgeschlagen.",true);return}loginView();$("day-code").value="";$("order-list").replaceChildren();$("table-list").replaceChildren();$("config-status").textContent="";notify("","", "login-message")};
async function loadConfig(){
  const {data,error}=await db.from("bonsai_order_config").select("*").eq("id",1).single();
  if(error){notify("Konfiguration konnte nicht geladen werden: "+error.message,true);return}
  $("day-code").value=data.daily_code;$("enabled").checked=data.enabled;
  $("config-status").textContent="Gespeicherter Code vom "+(data.code_date||"—")+" · "+(data.enabled?"Freigabe gespeichert (nur am Datum gültig)":"Deaktiviert");
}
$("generate").onclick=()=>{
  // Secure random digits; reject the small modulo-biased tail.
  const a=new Uint32Array(1);do{crypto.getRandomValues(a)}while(a[0]>=4294000000);
  $("day-code").value=String(a[0]%1000000).padStart(6,"0");
};
async function rpc(name,args){
  if(!isOwner)throw new Error("Nicht angemeldet.");
  const {data,error}=await db.rpc(name,args);
  if(error)throw error;if(!data?.ok)throw new Error(data?.message||"Aktion fehlgeschlagen.");
  return data;
}
async function action(work){
  if(busy||!isOwner)return;
  busy=true;
  try{await work()}
  catch(error){console.error(error);notify(error.message||"Aktion fehlgeschlagen.",true)}
  finally{busy=false;await refreshOrders()}
}
$("config-form").addEventListener("submit",e=>{
  e.preventDefault();
  action(async()=>{await rpc("bonsai_set_code",{p_code:$("day-code").value,p_enabled:$("enabled").checked});await loadConfig();notify("Tagescode und Freigabe gespeichert.")})
});
$("refresh").onclick=()=>refreshOrders();
async function refreshOrders(){
  if(!isOwner)return;
  if(loading||busy){refreshAgain=true;return;}
  loading=true;
  const revision=viewRevision,view=orderView.value,day=BonsaiDaily.today();
  const queryKey=view+":"+(view==="today"?day.date:"");
  if(queryKey!==lastQueryKey){
    lastQueryKey=queryKey;
    $("order-list").replaceChildren(el("p","","Wird geladen …"));
  }
  $("order-view-hint").textContent=orderHint(view,day);
  try{
    const [tables,orders]=await Promise.all([
      db.from("bonsai_tables").select("table_number,occupied,session_id").order("table_number"),
      orderQuery(view,day)
    ]);
    if(!isOwner)return;
    if(tables.error)throw tables.error;if(orders.error)throw orders.error;
    renderTables(tables.data||[]);
    if(revision!==viewRevision||(view==="today"&&BonsaiDaily.today().date!==day.date)){refreshAgain=true;return;}
    renderOrders(orders.data||[]);
  }catch(error){
    if(revision===viewRevision&&queryKey===lastQueryKey){
      $("order-list").replaceChildren(el("p","","Bestellliste momentan nicht abrufbar."));
    }
    notify("Aktualisierung fehlgeschlagen: "+error.message,true);
  }
  finally{loading=false;if(refreshAgain){refreshAgain=false;refreshOrders();}}
}
function renderTables(tables){
  $("table-list").replaceChildren();
  for(const t of tables){
    const card=el("article","table-card"+(t.occupied?" occupied":""));
    card.append(el("h4","","Tisch "+t.table_number),el("p","",t.occupied?"Besetzt":"Frei"));
    const button=el("button",t.occupied?"secondary":"primary",t.occupied?"Freigeben":"Besetzen");
    button.type="button";button.onclick=()=>action(async()=>{
      await rpc("bonsai_set_table",{p_table:t.table_number,p_occupied:!t.occupied});notify("Tisch "+t.table_number+" aktualisiert.")
    });
    const link=el("a","","Menülink öffnen");
    link.href=new URL("menu.html?table="+t.table_number,location.href).href;link.target="_blank";link.rel="noopener noreferrer";
    card.append(button,link);$("table-list").append(card)
  }
}
function renderOrders(orders){
  $("order-list").replaceChildren();
  if(!orders.length){$("order-list").append(el("p","",orderView.value==="today"?"Heute noch keine Testbestellungen.":"Keine Testbestellungen in dieser Ansicht."));return}
  const labels={pending:"Neu – wartet auf Freigabe",accepted:"Angenommen",rejected:"Abgelehnt",served:"Serviert (Test)",paid:"Bezahlt (Test)"};
  const transitions={pending:[["accepted","Annehmen","primary"],["rejected","Ablehnen","danger"]],accepted:[["served","Als serviert markieren","primary"]],served:[["paid","Als bezahlt markieren","primary"]]};
  for(const o of orders){
    const entry=el("article","order-entry "+(o.status==="pending"?"pending":""));
    entry.append(el("h4","","#"+o.id+" · Tisch "+o.table_number),el("div","meta",dateFormat.format(new Date(o.created_at))),el("div","summary",labels[o.status]||o.status));
    const list=el("ul");
    for(const item of o.items||[])list.append(el("li","",item.quantity+" × "+item.name+" — "+money.format(Number(item.subtotal))));
    entry.append(list);
    if(Number(o.discount_amount)>0){
      entry.append(el("div","meta","Zwischensumme: "+money.format(Number(o.subtotal))),
        el("div","summary","Rabatt ("+o.discount_code+"): −"+money.format(Number(o.discount_amount))));
    }
    entry.append(el("div","summary","Gesamtsumme: "+money.format(Number(o.total))));
    const actions=el("div","actions");
    for(const [status,label,cls] of transitions[o.status]||[]){
      const button=el("button",cls,label);button.type="button";button.onclick=()=>action(async()=>{
        await rpc("bonsai_order_status",{p_order:o.id,p_status:status});notify("Status von #"+o.id+" aktualisiert.")
      });actions.append(button)
    }
    entry.append(actions);$("order-list").append(entry)
  }
}
checkOwner().catch(error=>{console.error(error);loginView();notify("Verbindung fehlgeschlagen.",true,"login-message")});
