(() => {
  "use strict";
  // A4 PDF made locally from the same public menu items used on the website.
  // No personal information, external PDF service, database writes, or
  // additional third-party library. Canvas supports names in many languages.
  const buttons = [...document.querySelectorAll("[data-bonsai-pdf]")];
  const statuses = [...document.querySelectorAll("[data-bonsai-pdf-status]")];
  if (!buttons.length) return;
  const W = 595, H = 842, SCALE = 3, LEFT = 48, RIGHT = 547, BOTTOM = 774;
  const ink = "#222222", green = "#456034", muted = "#606760";
  const euro = new Intl.NumberFormat("de-DE", {style:"currency",currency:"EUR"});
  const clean = value => String(value ?? "").replace(/\s+/gu, " ").trim();
  let active = false;
  function notice(message, error=false) {
    for (const status of statuses) {
      status.textContent = message;
      status.classList.toggle("is-error", error);
    }
  }
  async function loadItems() {
    if (typeof db === "undefined") throw new Error("Datenbank nicht verfügbar");
    const rows = [];
    // Read every page of the public, available menu. Stable ordering avoids
    // missing records when the default API limit is reached.
    for (let start=0;;start+=500) {
      const {data,error} = await db.from("menu_items").select("*")
        .eq("available",true).order("id",{ascending:true})
        .range(start,start+499);
      if (error || !Array.isArray(data)) throw error || new Error("Ungültige Antwort");
      rows.push(...data);
      if (data.length < 500) break;
    }
    return rows;
  }
  function wrap(ctx, text, width) {
    const lines = [];
    let line = "";
    for (const word of clean(text).split(" ")) {
      const candidate = line ? line + " " + word : word;
      if (ctx.measureText(candidate).width <= width) { line = candidate; continue; }
      if (line) { lines.push(line); line = ""; }
      // Even long unbroken strings are wrapped inside the page margins.
      for (const ch of Array.from(word)) {
        if (line && ctx.measureText(line + ch).width > width) {
          lines.push(line); line = "";
        }
        line += ch;
      }
    }
    if (line) lines.push(line);
    return lines;
  }
  function labels(item) {
    const result = [];
    if ([1,2,3].includes(Number(item.bonsai_badge_rank)))
      result.push("#" + Number(item.bonsai_badge_rank));
    if (item.bonsai_badge_popular === true) result.push("Beliebt");
    if (item.bonsai_badge_new === true) result.push("Neu");
    if (item.bonsai_badge_bestseller === true) result.push("Bestseller");
    return result;
  }
  function renderPages(items) {
    const date = new Intl.DateTimeFormat("de-DE", {dateStyle:"medium", timeZone:"Europe/Berlin"}).format(new Date());
    const pages = [];
    let canvas, ctx, y, pageNumber=0;
    function font(size, weight="normal", family="Arial, Helvetica, sans-serif") {
      ctx.font = weight + " " + size + "px " + family;
    }
    function text(value,x,baseline,color=ink,align="left") {
      ctx.fillStyle = color; ctx.textAlign = align;
      ctx.fillText(value,x,baseline);
    }
    function rule(x1,x2,baseline,color="#d9e2d3") {
      ctx.strokeStyle = color; ctx.lineWidth=.8;
      ctx.beginPath(); ctx.moveTo(x1,baseline); ctx.lineTo(x2,baseline); ctx.stroke();
    }
    function blossom(cx,cy) {
      for(let i=0;i<5;i++){
        const a = i*2*Math.PI/5-Math.PI/2;
        ctx.beginPath();ctx.fillStyle="#e9a1b3";
        ctx.arc(cx+Math.cos(a)*4.3,cy+Math.sin(a)*4.3,3.8,0,Math.PI*2);
        ctx.fill();
      }
      ctx.fillStyle="#f8d3a0";ctx.beginPath();ctx.arc(cx,cy,2.1,0,Math.PI*2);ctx.fill();
    }
    function finishPage() {
      if(!canvas)return;
      rule(LEFT,RIGHT,792);
      font(9);text("Nur Testdaten · Keine echten Bestellungen",LEFT,807,muted);
      text("Seite "+pageNumber,RIGHT,807,muted,"right");
      text("© Yongchen Huang",LEFT,821,green);
      // Compress immediately, then release the large canvas. This keeps memory
      // use manageable even for full restaurant menus on mobile phones.
      const encoded=canvas.toDataURL("image/jpeg",.94).split(",")[1];
      if(!encoded)throw new Error("PDF-Bild konnte nicht erstellt werden");
      const binary=atob(encoded), bytes=new Uint8Array(binary.length);
      for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
      pages.push({width:canvas.width,height:canvas.height,bytes});
      canvas.width=1;canvas.height=1;
    }
    function newPage() {
      finishPage();pageNumber++;
      canvas = document.createElement("canvas");
      canvas.width=W*SCALE;canvas.height=H*SCALE;
      ctx=canvas.getContext("2d",{alpha:false});ctx.scale(SCALE,SCALE);
      ctx.fillStyle="#ffffff";ctx.fillRect(0,0,W,H);
      ctx.fillStyle="#f4f3ed";ctx.fillRect(0,0,W,132);
      font(37,"bold","Georgia, serif");
      text("bonsaı",W/2,58,ink,"center");
      const logoWidth=ctx.measureText("bonsaı").width;
      const iWidth=ctx.measureText("ı").width;
      blossom(W/2+logoWidth/2-iWidth/2,30);
      font(10,"bold");text("AUTHENTIC ASIAN KITCHEN",W/2,82,green,"center");
      font(22,"normal","Georgia, serif");text("Speisekarte",W/2,111,ink,"center");
      rule(LEFT,RIGHT,132);
      font(9,"bold");text("TESTVERSION · Unabhängiges Lernprojekt",LEFT,153,green);
      font(9);text("Stand: "+date,RIGHT,153,muted,"right");
      y=176;
    }
    function categoryTitle(name, continued=false) {
      font(17,"bold","Georgia, serif");
      const lines=wrap(ctx,name+(continued?" (Fortsetzung)":""),RIGHT-LEFT);
      const needed=lines.length*22+13;
      if (y+needed+32>BOTTOM) newPage();
      font(17,"bold","Georgia, serif");
      for(const line of lines){text(line,LEFT,y+17,green);y+=22;}
      rule(LEFT,RIGHT,y+1);y+=13;
    }
    function nextPage(category) {
      newPage();categoryTitle(category,true);
    }
    const grouped = new Map();
    for(const item of items) {
      const category=clean(item.category)||"Weitere Gerichte";
      if(!grouped.has(category))grouped.set(category,[]);
      grouped.get(category).push(item);
    }
    newPage();
    for(const [category, rows] of grouped){
      if(y+90>BOTTOM)newPage();
      categoryTitle(category);
      for(const item of rows){
        const name=clean(item.name)||"Gericht";
        const price=Number(item.price);
        const priceText=item.price!=null&&Number.isFinite(price)&&price>=0?euro.format(price):"Preis auf Anfrage";
        const desc=clean(item.description);
        const allergens=clean(item.allergens)||"Keine Angaben hinterlegt. Bitte fragen Sie das Personal.";
        const badges=labels(item);
        // Keep normal dish blocks together; very long descriptions can continue
        // gracefully on another page without cropping or dropping text.
        const lines=[];
        function addLines(value, size, weight, color, width=RIGHT-LEFT){
          if(!value)return;
          font(size,weight);
          for(const line of wrap(ctx,value,width))lines.push({line,size,weight,color,height:size+5});
        }
        font(12,"bold");const priceWidth=ctx.measureText(priceText).width;
        addLines(name,12,"bold",ink,RIGHT-LEFT-Math.max(92,priceWidth+18));
        lines[0].price=priceText;
        if(badges.length)addLines(badges.join(" · "),9,"bold",green);
        addLines(desc,10.5,"normal",ink);
        addLines("Allergene: "+allergens,9,"normal",muted);
        const total=lines.reduce((sum,line)=>sum+line.height,0)+13;
        if(y+total>BOTTOM&&y>218)nextPage(category);
        for(const entry of lines){
          if(y+entry.height>BOTTOM)nextPage(category);
          font(entry.size,entry.weight);
          text(entry.line,LEFT,y+entry.size,entry.color);
          if(entry.price)text(entry.price,RIGHT,y+entry.size,green,"right");
          y+=entry.height;
        }
        rule(LEFT,RIGHT,y+5,"#eeeeea");y+=13;
      }
      y+=10;
    }
    if(!items.length){font(13);text("Derzeit sind keine Gerichte verfügbar.",LEFT,y+17,muted);}
    finishPage();
    return pages;
  }
  // Serialize JPEG pages into a small standards-compatible PDF file.
  // The byte offsets and stream lengths are calculated from the actual bytes.
  async function makePdf(pages) {
    const encoder=new TextEncoder(), chunks=[], offsets=[0];
    let length=0;
    function push(value){
      const bytes=typeof value==="string"?encoder.encode(value):value;
      chunks.push(bytes);length+=bytes.length;
    }
    function start(id){offsets[id]=length;push(id+" 0 obj\n");}
    function end(){push("\nendobj\n");}
    const pageIds=pages.map((_,i)=>3+3*i);
    push("%PDF-1.4\n%");push(new Uint8Array([226,227,207,211,10]));
    start(1);push("<< /Type /Catalog /Pages 2 0 R >>");end();
    start(2);push("<< /Type /Pages /Count "+pages.length+" /Kids ["+pageIds.map(id=>id+" 0 R").join(" ")+"] >>");end();
    for(let i=0;i<pages.length;i++){
      const page=pages[i], id=pageIds[i], imageId=id+1, streamId=id+2;
      const bytes=page.bytes;
      start(id);push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+W+" "+H+"] /Resources << /XObject << /Im0 "+imageId+" 0 R >> >> /Contents "+streamId+" 0 R >>");end();
      start(imageId);push("<< /Type /XObject /Subtype /Image /Width "+page.width+" /Height "+page.height+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+bytes.length+" >>\nstream\n");
      push(bytes);push("\nendstream");end();
      const drawing="q\n"+W+" 0 0 "+H+" 0 0 cm\n/Im0 Do\nQ\n";
      start(streamId);push("<< /Length "+encoder.encode(drawing).length+" >>\nstream\n"+drawing+"endstream");end();
    }
    const xref=length;
    push("xref\n0 "+offsets.length+"\n0000000000 65535 f \n");
    for(let id=1;id<offsets.length;id++)push(String(offsets[id]).padStart(10,"0")+" 00000 n \n");
    push("trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");
    return new Blob(chunks,{type:"application/pdf"});
  }
  async function download() {
    if(active)return;active=true;
    for(const button of buttons)button.disabled=true;
    notice("Aktuelle Speisekarte wird erstellt …");
    let pages=[];
    try{
      const items=await loadItems();
      pages=renderPages(items);
      const pdf=await makePdf(pages);
      const url=URL.createObjectURL(pdf), link=document.createElement("a");
      link.href=url;link.download="Bonsai-Speisekarte.pdf";
      document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
      notice("PDF erstellt. Bitte prüfen Sie Ihre Downloads.");
    }catch(error){
      console.error("Speisekarte PDF:",error);
      notice("Die Speisekarte konnte nicht als PDF erstellt werden. Bitte versuchen Sie es erneut.",true);
    }finally{
      pages.length=0;
      active=false;for(const button of buttons)button.disabled=false;
    }
  }
  for(const button of buttons)button.addEventListener("click",download);
})();
