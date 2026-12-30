(() => {
  "use strict";
  const root=document.getElementById("bonsai-reviews");
  if(!root||typeof db==="undefined")return;
  const make=(tag,cls="",text="")=>{
    const node=document.createElement(tag);node.className=cls;node.textContent=text;return node;
  };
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
  function stars(value){
    const base=make("span","review-stars","★★★★★");
    const fill=make("span","review-stars-fill","★★★★★");
    fill.style.width=(Math.max(0,Math.min(5,value))/5*100)+"%";
    fill.setAttribute("aria-hidden","true");base.append(fill);
    base.setAttribute("aria-label",value+" von 5 Sternen");
    base.setAttribute("role","img");return base;
  }
  const link=(text,url,cls)=>{
    const a=make("a",cls,text);a.href=url;a.target="_blank";a.rel="noopener noreferrer";return a;
  };
  const button=(text,label)=>{
    const b=make("button","",text);b.type="button";b.setAttribute("aria-label",label);return b;
  };
  async function load(){
    const settings=await db.from("bonsai_review_settings")
      .select("enabled,rating,rating_count,checked_on,maps_url").eq("id",1).eq("enabled",true).maybeSingle();
    if(settings.error||!settings.data)return;
    const cfg=settings.data;
    const rating=Number(cfg.rating),count=Number(cfg.rating_count),maps=mapsUrl(cfg.maps_url);
    if(!maps||!cfg.checked_on||!Number.isFinite(rating)||rating<1||rating>5||!Number.isInteger(count)||count<1)return;
    root.replaceChildren();
    root.append(make("h2","","Das sagen unsere Gäste"));
    const heading=make("div","review-rating");
    heading.append(stars(rating),make("strong","",rating.toLocaleString("de-DE",{minimumFractionDigits:1,maximumFractionDigits:1})+" / 5"));
    heading.append(make("p","review-meta",count.toLocaleString("de-DE")+" Google-Bewertungen · Gesamtbewertung"));
    heading.append(make("p","review-meta","Stand: "+cfg.checked_on.split("-").reverse().join(".")+" · manuell geprüft, keine Live-Daten"));
    root.append(heading);
    // Public policy and explicit conditions both restrict this to selected published reviews.
    const reviews=await db.from("bonsai_review_quotes")
      .select("id,author,quote_text,stars,source_url,sort_order")
      .eq("published",true).eq("permission_confirmed",true)
      .order("sort_order").order("id").limit(15);
    if(!reviews.error){
      const rows=(reviews.data||[]).filter(r=>mapsUrl(r.source_url)&&[4,5].includes(Number(r.stars))&&r.quote_text&&r.author);
      if(rows.length)renderCarousel(rows);
    }
    root.append(link("Alle Bewertungen auf Google Maps ansehen ↗",maps,"review-all-link"));
    root.hidden=false;
  }
  function renderCarousel(rows){
    root.append(make("p","review-filter-note","Ausgewählte positive Bewertungen (4–5 Sterne), manuell zusammengestellt."));
    const viewport=make("div","review-viewport");
    const track=make("div","review-track");viewport.append(track);
    const slides=[];
    for(const row of rows){
      const slide=make("article","review-slide");
      slide.append(stars(Number(row.stars)),make("blockquote","",row.quote_text),
        make("div","review-author",row.author),link("Original auf Google Maps ↗",mapsUrl(row.source_url),"review-source-link"));
      track.append(slide);slides.push(slide);
    }
    root.append(viewport);
    if(rows.length===1)return;
    const controls=make("div","review-controls");
    const prev=button("←","Vorherige Bewertung");
    const next=button("→","Nächste Bewertung");
    const dots=make("div","review-dots");
    const reduce=typeof window.matchMedia==="function"&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let index=0,paused=reduce,hover=false,focus=false,clock=null;
    const pause=button(paused?"Abspielen":"Pause",paused?"Automatische Wiedergabe starten":"Automatische Wiedergabe pausieren");
    pause.className="review-pause";
    const dotButtons=rows.map((_,i)=>button(String(i+1),"Bewertung "+(i+1)));
    dots.append(...dotButtons);
    controls.append(prev,dots,next,pause);root.append(controls);
    function show(i){
      index=(i+rows.length)%rows.length;
      track.style.transform="translateX(-"+index*100+"%)";
      slides.forEach((slide,n)=>{
        slide.setAttribute("aria-hidden",String(index!==n));
        for(const a of slide.querySelectorAll("a"))a.tabIndex=index===n?0:-1;
      });
      dotButtons.forEach((b,n)=>b.setAttribute("aria-current",String(n===index)));
    }
    function restart(){
      clearInterval(clock);
      if(!paused&&!hover&&!focus&&!document.hidden)clock=setInterval(()=>show(index+1),6500);
    }
    const go=i=>{show(i);restart();};
    prev.onclick=()=>go(index-1);next.onclick=()=>go(index+1);
    dotButtons.forEach((b,i)=>b.onclick=()=>go(i));
    pause.onclick=()=>{
      paused=!paused;pause.textContent=paused?"Abspielen":"Pause";
      pause.setAttribute("aria-label",paused?"Automatische Wiedergabe starten":"Automatische Wiedergabe pausieren");restart();
    };
    root.addEventListener("mouseenter",()=>{hover=true;restart();});
    root.addEventListener("mouseleave",()=>{hover=false;restart();});
    root.addEventListener("focusin",()=>{focus=true;restart();});
    root.addEventListener("focusout",e=>{if(!root.contains(e.relatedTarget)){focus=false;restart();}});
    document.addEventListener("visibilitychange",restart);
    show(0);restart();
  }
  load().catch(error=>{console.error("Review showcase unavailable:",error);root.hidden=true;});
})();
