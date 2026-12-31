(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const grid = byId("gallery-grid");
  if (!grid) return;
  const status = byId("gallery-status"), more = byId("gallery-more");
  const dialog = byId("gallery-dialog"), fullImage = byId("gallery-full-image");
  const imageError = byId("gallery-image-error"), caption = byId("gallery-caption");
  const category = byId("gallery-category"), position = byId("gallery-position");
  const previous = byId("gallery-previous"), next = byId("gallery-next"), close = byId("gallery-close");
  const BATCH = 6;
  let records = [], wanted = BATCH, index = 0, opener = null;
  const cards = new Map(), failed = new Set();

  const clean = value => String(value ?? "").trim();
  function safeImage(value) {
    if (!clean(value)) return null;
    try {
      const url = new URL(clean(value), location.href);
      if (url.username || url.password) return null;
      if (url.protocol === "https:" ||
          (url.protocol === "http:" && url.origin === location.origin)) return url.href;
    } catch (_) {}
    return null;
  }
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function usable() { return records.filter(item => !failed.has(item.url)); }
  function setStatus(text) { status.textContent = text; }
  async function load() {
    if (typeof db === "undefined") throw new Error("Supabase nicht verfügbar");
    const rows = [];
    // Same menu data as the public Speisekarte, no separate gallery table.
    for (let start=0;;start+=500) {
      const result = await db.from("menu_items").select("id,name,category,image_url")
        .eq("available",true).order("id",{ascending:true}).range(start,start+499);
      if (result.error || !Array.isArray(result.data)) throw result.error || new Error("Ungültige Antwort");
      rows.push(...result.data);
      if (result.data.length < 500) break;
    }
    const seen = new Set();
    records = rows.flatMap(row => {
      const url = safeImage(row.image_url), name = clean(row.name);
      if (!url || !name || seen.has(url)) return [];
      seen.add(url);
      return [{url,name,category:clean(row.category)}];
    });
    render();
  }
  function makeCard(item) {
    const card = el("button","gallery-card");
    card.type = "button";
    card.setAttribute("aria-label",item.name+" – Foto vergrößern");
    const photoWrap = el("span","gallery-photo-wrap");
    const img = el("img","gallery-photo");
    img.alt = item.name;
    img.loading = "lazy";
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    img.addEventListener("error",()=>{
      failed.add(item.url);
      cards.delete(item.url);
      card.remove();
      render();
    },{once:true});
    const expand = el("span","gallery-expand","↗");
    expand.setAttribute("aria-hidden","true");
    photoWrap.append(img,expand);
    const info = el("span","gallery-card-info");
    info.append(el("span","gallery-dish",item.name));
    if(item.category) info.append(el("span","gallery-dish-category",item.category));
    card.append(photoWrap,info);
    card.addEventListener("click",()=>open(item,card));
    img.src = item.url;
    return card;
  }
  function render() {
    const items = usable();
    const visible = items.slice(0,wanted);
    const visibleUrls = new Set(visible.map(item=>item.url));
    for (const [url,card] of cards) {
      if (!visibleUrls.has(url)) { card.remove(); cards.delete(url); }
    }
    for (const item of visible) {
      if (!cards.has(item.url)) {
        const card = makeCard(item);
        cards.set(item.url,card);
        grid.append(card);
      }
    }
    grid.setAttribute("aria-busy","false");
    more.hidden = items.length <= wanted;
    if (!items.length) setStatus("Derzeit sind keine Fotos verfügbar.");
    else setStatus("");
  }
  function show(i) {
    const items = usable();
    if (!items.length) { if (dialog.open) dialog.close(); return; }
    index = (i+items.length)%items.length;
    const item = items[index];
    imageError.hidden = true;
    fullImage.hidden = false;
    fullImage.alt = item.name;
    fullImage.src = item.url;
    caption.textContent = item.name;
    category.textContent = item.category;
    position.textContent = (index+1)+" / "+items.length;
    previous.disabled = next.disabled = items.length<2;
  }
  function open(item,card) {
    // Older browsers without native dialog still open the chosen image.
    if (typeof dialog.showModal !== "function") {
      window.open(item.url,"_blank","noopener,noreferrer"); return;
    }
    opener = card;
    show(usable().findIndex(entry=>entry.url===item.url));
    if (!dialog.open) dialog.showModal();
    close.focus();
  }
  fullImage.addEventListener("error",()=>{
    if(!dialog.open)return;
    fullImage.hidden = true;
    imageError.hidden = false;
  });
  more.addEventListener("click",()=>{
    const firstNew = usable()[wanted];
    wanted += BATCH;
    render();
    if(more.hidden && firstNew) cards.get(firstNew.url)?.focus();
  });
  previous.addEventListener("click",()=>show(index-1));
  next.addEventListener("click",()=>show(index+1));
  close.addEventListener("click",()=>dialog.close());
  dialog.addEventListener("keydown",event=>{
    if(event.key==="ArrowLeft"){event.preventDefault();show(index-1);}
    if(event.key==="ArrowRight"){event.preventDefault();show(index+1);}
  });
  dialog.addEventListener("click",event=>{if(event.target===dialog)dialog.close();});
  dialog.addEventListener("close",()=>{fullImage.removeAttribute("src");if(opener?.isConnected)opener.focus();});

  load().catch(error=>{
    console.error("Food gallery unavailable:",error);
    grid.setAttribute("aria-busy","false");
    setStatus("Die Galerie konnte nicht geladen werden. Bitte versuchen Sie es später erneut.");
  });
})();
