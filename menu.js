const menuList = document.getElementById("menu-list");
const categoriesContainer = document.getElementById("categories");
const cartItems = document.getElementById("cart-items");
const cartTotal = document.getElementById("cart-total");
const orderForm = document.getElementById("order-form");
const tableInput = document.getElementById("order-table");
const codeInput = document.getElementById("order-code");
const orderMessage = document.getElementById("order-message");
const submitButton = document.getElementById("submit-order");
const discountInput=document.getElementById("discount-code");
const applyDiscountButton=document.getElementById("apply-discount");
const removeDiscountButton=document.getElementById("remove-discount");
const discountMessage=document.getElementById("discount-message");
const discountSubtotalRow=document.getElementById("discount-subtotal-row");
const discountPriceRow=document.getElementById("discount-price-row");
const discountSubtotal=document.getElementById("discount-subtotal");
const discountAmount=document.getElementById("discount-amount");
let discountQuote=null;
const currency = new Intl.NumberFormat("de-DE", {style:"currency",currency:"EUR"});
const cart = new Map();
let menuItems = [], currentCategory = "Alle", busy = false, requestId = null, requestSignature = null;
const tableParam = new URLSearchParams(location.search).get("table");
if (tableParam && /^[1-9][0-9]{0,2}$/.test(tableParam)) {
  tableInput.value = tableParam;
  document.getElementById("table-context").textContent = "Tisch " + tableParam + " · Testbestellung";
} else {
  document.getElementById("table-context").textContent = "Speisekarte frei ansehen oder eine Testbestellung mit Tagescode erstellen.";
}
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
function message(text, error=false) {
  orderMessage.textContent = text;
  orderMessage.className = error ? "error-text" : "success-text";
}
const cartPayload=()=>[...cart.values()].map(({item,quantity})=>({id:String(item.id),quantity})).sort((a,b)=>a.id.localeCompare(b.id));
const discountCode=()=>discountInput.value.trim().toUpperCase();
const quoteSignature=()=>JSON.stringify([Number(tableInput.value),codeInput.value,cartPayload(),discountCode()]);
function discountNotice(text,kind=""){
  discountMessage.textContent=text;discountMessage.className="discount-note "+kind;
}
function invalidateDiscount(){
  if(discountQuote||discountCode()){
    discountQuote=null;
    discountNotice("Rabattcode bitte erneut prüfen.");
  }
}
function lockOrderFields(locked){
  for(const field of [tableInput,codeInput,discountInput])field.disabled=locked;
}
for(const field of [tableInput,codeInput,discountInput]){
  field.addEventListener("input",()=>{invalidateDiscount();renderCart();});
}
removeDiscountButton.onclick=()=>{
  if(busy)return;
  discountInput.value="";discountQuote=null;
  discountNotice("Bitte zuerst Gerichte, Tischnummer und Tagescode eingeben. Nur Testcodes.");
  renderCart();
};
applyDiscountButton.onclick=async()=>{
  if(busy)return;
  if(!cart.size){discountNotice("Bitte zuerst Gerichte auswählen.","error");return;}
  const promo=discountCode();
  if(!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(promo)){discountNotice("Bitte einen gültigen Code eingeben (3–32 Zeichen).","error");return;}
  if(!orderForm.reportValidity()){discountNotice("Bitte Tischnummer und Tagescode eingeben.","error");return;}
  discountInput.value=promo;discountQuote=null;
  const signature=quoteSignature();
  busy=true;lockOrderFields(true);renderCart();discountNotice("Rabattcode wird geprüft …");
  try{
    const {data,error}=await statusTimeout(db.rpc("bonsai_discounted_order",{
      p_table:Number(tableInput.value),p_code:codeInput.value,p_items:cartPayload(),p_request_id:null,
      p_discount_code:promo,p_preview:true,p_expected_total:null
    }),12000);
    if(error)throw error;
    if(!data?.ok){discountNotice(data?.message||"Rabattcode konnte nicht angewendet werden.","error");return;}
    const subtotal=Number(data.subtotal),discount=Number(data.discount_amount),total=Number(data.total);
    if(![subtotal,discount,total].every(Number.isFinite)||discount<=0||total<0||data.discount_code!==promo)
      throw new Error("Unbekannte Rabattantwort");
    discountQuote={signature,subtotal,discount,total,code:promo};
    const description=data.kind==="coupon"?Number(data.value).toLocaleString("de-DE")+" % Rabatt":"Gutschein "+currency.format(Number(data.value));
    discountNotice(description+" angewendet. Gültigkeit wird beim Absenden erneut geprüft.","success");
  }catch(error){discountNotice("Rabattcode konnte nicht geprüft werden. Bitte erneut versuchen.","error");}
  finally{busy=false;lockOrderFields(false);renderCart();}
};

// Only random private submission tokens from this browser tab are checked.
// We do not expose the order list or need to store the daily code.
const orderReceiptKey="bonsai-order-receipts-v1";
const orderLabels={pending:"Wartet auf Bestätigung des Personals",accepted:"Testbestellung angenommen",rejected:"Testbestellung abgelehnt",served:"Serviert (Test)",paid:"Bezahlt (Test)"};
const terminalOrderStatuses=new Set(["rejected","paid"]);
let receipts=[],checkingStatus=false,statusOffline=false;
try {
  const saved=JSON.parse(sessionStorage.getItem(orderReceiptKey)||"[]");
  if(Array.isArray(saved))receipts=saved.filter(r=>typeof r.token==="string"&&r.id!=null&&Object.hasOwn(orderLabels,r.status)).slice(0,10);
} catch (_) {}
const receiptSection=el("section");
receiptSection.id="customer-order-status";
receiptSection.setAttribute("aria-live","polite");
receiptSection.hidden=true;
orderForm.after(receiptSection);
function saveReceipts(){
  try{sessionStorage.setItem(orderReceiptKey,JSON.stringify(receipts));}catch(_){}
}
function renderReceipts(){
  receiptSection.hidden=receipts.length===0;
  receiptSection.replaceChildren();
  if(!receipts.length)return;
  receiptSection.append(el("h3","","Ihre Testbestellungen"));
  if(statusOffline)receiptSection.append(el("p","error-text","Live-Status momentan nicht abrufbar. Letzter bekannter Stand:"));
  for(const r of receipts){
    const row=el("div","cart-row");
    const content=el("div","cart-row-name");
    const style=r.status==="rejected"?"error-text":r.status==="pending"?"cart-row-price":"success-text";
    content.append(el("strong","","Testbestellung #"+r.id),el("div",style,orderLabels[r.status]));
    if(Number.isFinite(r.total))content.append(el("div","cart-row-price",currency.format(r.total)));
    row.append(content);receiptSection.append(row);
  }
}
function rememberOrder(data,token){
  const existing=receipts.find(r=>r.token===token);
  if(!existing)receipts.unshift({token,id:data.order_id,total:Number(data.total),status:Object.hasOwn(orderLabels,data.status)?data.status:"pending"});
  receipts=receipts.slice(0,10);saveReceipts();renderReceipts();checkOrders();
}
async function statusTimeout(promise,ms){
  let timer;
  try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error("timeout")),ms);})]);}
  finally{clearTimeout(timer);}
}
async function checkOrders(){
  if(checkingStatus||document.hidden)return;
  const active=receipts.filter(r=>!terminalOrderStatuses.has(r.status)).map(r=>r.token);
  if(!active.length)return;
  checkingStatus=true;
  try{
    const {data,error}=await statusTimeout(db.rpc("bonsai_get_order_statuses",{p_request_ids:active}),12000);
    if(error||!data?.ok||!Array.isArray(data.orders))throw error||new Error("Status nicht verfügbar");
    let changed=statusOffline;statusOffline=false;
    for(const result of data.orders){
      const r=receipts.find(x=>x.token===result.request_id&&String(x.id)===String(result.order_id));
      if(r&&Object.hasOwn(orderLabels,result.status)&&r.status!==result.status){r.status=result.status;changed=true;}
    }
    if(changed){saveReceipts();renderReceipts();}
  }catch(error){if(!statusOffline){statusOffline=true;renderReceipts();}}
  finally{checkingStatus=false;}
}
renderReceipts();
setInterval(checkOrders,5000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)checkOrders();});
checkOrders();

async function loadMenu() {
  try {
    const {data,error} = await db.from("menu_items").select("*").eq("available",true).order("id",{ascending:true});
    if (error) throw error;
    menuItems = data || [];
    renderCategories(); renderMenu(); renderCart();
  } catch(error) {
    console.error(error);
    menuList.textContent = "Die Speisekarte konnte nicht geladen werden.";
  }
}
function renderCategories() {
  categoriesContainer.replaceChildren();
  for (const category of ["Alle", ...new Set(menuItems.map(item=>item.category))]) {
    const button = el("button","category-button",category);
    button.type="button";
    button.classList.toggle("active",category===currentCategory);
    button.setAttribute("aria-pressed",String(category===currentCategory));
    button.onclick=()=>{currentCategory=category;renderCategories();renderMenu()};
    categoriesContainer.append(button);
  }
}
function renderMenu() {
  menuList.replaceChildren();
  const items = menuItems.filter(item=>currentCategory==="Alle" || item.category===currentCategory);
  if (!items.length) {menuList.textContent="Keine Gerichte verfügbar.";return}
  for (const item of items) {
    const card=el("article","menu-item");
    if (item.image_url) {
      try {
        const url=new URL(item.image_url,location.href);
        if (url.protocol==="https:" || (url.origin===location.origin && url.protocol==="http:")) {
          const image=el("img","menu-image");
          image.alt=item.name;image.loading="lazy";image.referrerPolicy="no-referrer";
          image.addEventListener("error",()=>image.remove());image.src=url.href;card.append(image);
        }
      } catch {}
    }
    const content=el("div","menu-content");
    content.append(el("div","menu-category",item.category));
    if(window.BonsaiMenuBadges){
      const badges=window.BonsaiMenuBadges.render(item);
      if(!badges.hidden)content.append(badges);
    }
    content.append(el("h3","",item.name),el("p","menu-description",item.description||""),el("div","menu-price",currency.format(Number(item.price))));
    const details=el("details","menu-allergens");
    details.append(el("summary","","Allergeninformationen"),el("p","",item.allergens?.trim()||"Keine Angaben hinterlegt. Bitte fragen Sie das Personal."));
    content.append(details);
    const add=el("button","green-button","+ Zur Auswahl");
    add.type="button";add.onclick=()=>changeQuantity(item,1);
    content.append(add);card.append(content);menuList.append(card);
  }
}
function changeQuantity(item,delta) {
  if(busy)return;
  const key=String(item.id);
  const old=cart.get(key)?.quantity||0;
  const qty=old+delta;
  const total=[...cart.values()].reduce((s,x)=>s+x.quantity,0);
  if(qty>10 || (delta>0&&total>=40)){message("Maximal 10 pro Gericht und 40 Artikel pro Bestellung.",true);return}
  if(qty<=0)cart.delete(key);else cart.set(key,{item,quantity:qty});
  invalidateDiscount();message("");renderCart();
}
function renderCart() {
  cartItems.replaceChildren();
  let total=0;
  if(!cart.size)cartItems.append(el("p","cart-note","Noch keine Gerichte ausgewählt."));
  for(const {item,quantity} of cart.values()){
    const subtotal=Number(item.price)*quantity;total+=subtotal;
    const row=el("div","cart-row");
    const name=el("div","cart-row-name");
    name.append(el("div","",item.name),el("div","cart-row-price",currency.format(subtotal)));
    const minus=el("button","quantity-button","−"),plus=el("button","quantity-button","+");
    for(const b of [minus,plus])b.type="button";
    minus.setAttribute("aria-label",item.name+" reduzieren");
    plus.setAttribute("aria-label",item.name+" hinzufügen");
    minus.disabled=busy;plus.disabled=busy||quantity>=10;
    minus.onclick=()=>changeQuantity(item,-1);plus.onclick=()=>changeQuantity(item,1);
    row.append(name,minus,el("span","",String(quantity)),plus);cartItems.append(row);
  }
  const quoteValid=discountQuote&&discountQuote.signature===quoteSignature();
  discountSubtotalRow.hidden=!quoteValid;
  discountPriceRow.hidden=!quoteValid;
  if(quoteValid){
    discountSubtotal.textContent=currency.format(discountQuote.subtotal);
    discountAmount.textContent="−"+currency.format(discountQuote.discount);
  }
  cartTotal.textContent=currency.format(quoteValid?discountQuote.total:total);
  applyDiscountButton.disabled=busy||!cart.size;
  removeDiscountButton.disabled=busy;
  submitButton.disabled=busy||!cart.size;
}
orderForm.addEventListener("submit",async event=>{
  event.preventDefault();
  if(busy||!cart.size||!orderForm.reportValidity())return;
  const code=codeInput.value,table=Number(tableInput.value),promo=discountCode();
  if(promo&&(!discountQuote||discountQuote.signature!==quoteSignature())){
    discountNotice("Bitte zuerst den Rabattcode prüfen und anwenden.","error");return;
  }
  const items=cartPayload();
  const signature=JSON.stringify([table,items,promo]);
  if(signature!==requestSignature||!requestId){requestId=crypto.randomUUID();requestSignature=signature}
  busy=true;lockOrderFields(true);renderCart();message("Testbestellung wird gesendet…");
  try{
    const {data,error}=await statusTimeout(db.rpc("bonsai_discounted_order",{
      p_table:table,p_code:code,p_items:items,p_request_id:requestId,
      p_discount_code:promo||null,p_preview:false,p_expected_total:promo?discountQuote.total:null
    }),12000);
    if(error)throw error;
    if(!data?.ok){
      message(data?.message||"Bestellung nicht möglich.",true);
      if(promo){discountQuote=null;discountNotice("Bitte Rabattcode erneut prüfen.","error");}
      return;
    }
    const expected=promo?discountQuote.total:[...cart.values()].reduce((s,x)=>s+Number(x.item.price)*x.quantity,0);
    const changed=Math.round(expected*100)!==Math.round(Number(data.total)*100);
    rememberOrder(data,requestId);
    cart.clear();requestId=null;requestSignature=null;codeInput.value="";discountInput.value="";discountQuote=null;
    discountNotice("Bitte zuerst Gerichte, Tischnummer und Tagescode eingeben. Nur Testcodes.");
    const savedDiscount=Number(data.discount_amount)>0?" · Rabatt: "+currency.format(Number(data.discount_amount)):"";
    message("Testbestellung #"+data.order_id+" gespeichert. Gesamt: "+currency.format(Number(data.total))+savedDiscount+". Status siehe unten."+(changed?" Der aktuelle Datenbankpreis wurde verwendet.":""),false);
  }catch(error){
    console.error(error);message("Übertragung nicht bestätigt. Bitte erneut mit unverändertem Warenkorb versuchen.",true);
  }finally{busy=false;lockOrderFields(false);renderCart();}
});
loadMenu();
