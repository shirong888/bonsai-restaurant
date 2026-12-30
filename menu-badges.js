(() => {
  "use strict";
  // A fixed vocabulary; arbitrary database text is never interpreted as HTML.
  function normalize(item) {
    const rank = Number(item.bonsai_badge_rank);
    return {
      bonsai_badge_rank: [1,2,3].includes(rank) ? rank : null,
      bonsai_badge_popular: item.bonsai_badge_popular === true,
      bonsai_badge_new: item.bonsai_badge_new === true,
      bonsai_badge_bestseller: item.bonsai_badge_bestseller === true
    };
  }
  function render(item) {
    const state=normalize(item);
    const entries=[];
    if(state.bonsai_badge_rank)entries.push(["rank","🏅","#"+state.bonsai_badge_rank]);
    if(state.bonsai_badge_popular)entries.push(["popular","🔥","Beliebt"]);
    if(state.bonsai_badge_new)entries.push(["new","✦","Neu"]);
    if(state.bonsai_badge_bestseller)entries.push(["bestseller","★","Bestseller"]);
    const wrapper=document.createElement("div");
    wrapper.className="bonsai-menu-badges";
    wrapper.hidden=entries.length===0;
    for(const [type,icon,label] of entries){
      const badge=document.createElement("span");
      badge.className="bonsai-menu-badge badge-"+type;
      const symbol=document.createElement("span");
      symbol.setAttribute("aria-hidden","true");symbol.textContent=icon;
      const text=document.createElement("span");text.textContent=label;
      badge.append(symbol,text);wrapper.append(badge);
    }
    return wrapper;
  }
  window.BonsaiMenuBadges=Object.freeze({normalize,render});
})();
