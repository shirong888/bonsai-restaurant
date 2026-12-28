const menuList = document.getElementById("menu-list");
const categoriesContainer = document.getElementById("categories");
const cartItems = document.getElementById("cart-items");
const cartTotal = document.getElementById("cart-total");
const orderForm = document.getElementById("order-form");
const tableInput = document.getElementById("order-table");
const codeInput = document.getElementById("order-code");
const orderMessage = document.getElementById("order-message");
const submitButton = document.getElementById("submit-order");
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
    content.append(el("div","menu-category",item.category),el("h3","",item.name),el("p","menu-description",item.description||""),el("div","menu-price",currency.format(Number(item.price))));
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
  message("");renderCart();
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
  cartTotal.textContent=currency.format(total);submitButton.disabled=busy||!cart.size;
}
orderForm.addEventListener("submit",async event=>{
  event.preventDefault();
  if(busy||!cart.size||!orderForm.reportValidity())return;
  const code=codeInput.value, table=Number(tableInput.value);
  const items=[...cart.values()].map(({item,quantity})=>({id:String(item.id),quantity})).sort((a,b)=>a.id.localeCompare(b.id));
  const signature=JSON.stringify([table,items]);
  if(signature!==requestSignature||!requestId){requestId=crypto.randomUUID();requestSignature=signature}
  busy=true;tableInput.disabled=true;codeInput.disabled=true;renderCart();message("Testbestellung wird gesendet…");
  try{
    const {data,error}=await db.rpc("bonsai_submit_order",{p_table:table,p_code:code,p_items:items,p_request_id:requestId});
    if(error)throw error;
    if(!data?.ok){message(data?.message||"Bestellung nicht möglich.",true);return}
    const expected=[...cart.values()].reduce((s,x)=>s+Number(x.item.price)*x.quantity,0);
    const changed=Math.round(expected*100)!==Math.round(Number(data.total)*100);
    cart.clear();requestId=null;requestSignature=null;codeInput.value="";
    message("Testbestellung #"+data.order_id+" eingegangen · "+currency.format(Number(data.total))+".\nWartet auf Bestätigung des Personals."+(changed?" Der aktuelle Datenbankpreis wurde verwendet.":""),false);
  }catch(error){
    console.error(error);message("Übertragung nicht bestätigt. Bitte erneut mit unverändertem Warenkorb versuchen.",true);
  }finally{busy=false;tableInput.disabled=false;codeInput.disabled=false;renderCart()}
});
loadMenu();
