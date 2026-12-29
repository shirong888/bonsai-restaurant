(() => {
  "use strict";
  const init = () => {
    const form = document.getElementById("reservation-form");
    if (!form) return;
    const name = document.getElementById("reservation-name");
    const date = document.getElementById("reservation-date");
    const time = document.getElementById("reservation-time");
    const guests = document.getElementById("reservation-guests");
    const button = document.getElementById("reservation-button");
    const fresh = document.getElementById("reservation-new");
    const message = document.getElementById("reservation-message");
    const storageKey = "bonsai-reservation-pending-v1";
    const receiptKey = "bonsai-reservation-receipt-v1";
    let pending = null, busy = false, completed = false, receipt = null, checking = false;
    const receiptLabels = {
      pending: "Wartet auf Freigabe.",
      accepted: "Ihre Testreservierung wurde angenommen.",
      declined: "Ihre Testreservierung wurde abgelehnt."
    };
    const status = (text, kind = "") => {
      message.textContent = text;
      message.className = "reservation-result " + kind;
    };
    const berlinDate = () => {
      const parts = new Intl.DateTimeFormat("en-CA", {timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
      const part = name => parts.find(x => x.type === name).value;
      return part("year") + "-" + part("month") + "-" + part("day");
    };
    const offsetDate = (d, days) => {
      const t = new Date(d + "T00:00:00Z");
      t.setUTCDate(t.getUTCDate() + days);
      return t.toISOString().slice(0,10);
    };
    const populate = (selected="") => {
      time.replaceChildren(new Option("Uhrzeit auswählen",""));
      if (!date.value) return;
      const weekday = new Date(date.value+"T00:00:00Z").getUTCDay();
      const split = weekday >= 1 && weekday <= 4;
      for (let m=660; m<=(split?1260:1320); m+=30) {
        if(split && m>=900 && m<1020) continue;
        const t=String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
        time.add(new Option(t,t));
      }
      time.value=selected;
    };
    const lockFields = locked => { for(const input of [name,date,time,guests]) input.disabled=locked; };
    const remember = () => { try { sessionStorage.setItem(storageKey,JSON.stringify(pending)); } catch (_) {} };
    const forget = () => { pending=null; try { sessionStorage.removeItem(storageKey); } catch (_) {} };
    const forgetReceipt = () => { receipt=null; try { sessionStorage.removeItem(receiptKey); } catch (_) {} };
    const rememberReceipt = () => { try { sessionStorage.setItem(receiptKey,JSON.stringify(receipt)); } catch (_) {} };
    const showReceipt = (offline=false) => {
      if(!receipt) return;
      const label=receiptLabels[receipt.status]||"Status unbekannt.";
      const kind=offline?"wait":receipt.status==="declined"?"error":receipt.status==="pending"?"wait":"success";
      status("Testanfrage #"+receipt.id+" · "+label+" Keine echte Reservierung."+
        (offline?" Status momentan nicht abrufbar; letzter bekannter Stand.":""),kind);
    };
    const reset = (clearPending = true) => {
      completed=false; if (clearPending) {forget();forgetReceipt();} lockFields(false);
      date.min=berlinDate(); date.max=offsetDate(date.min,90);
      name.value=""; date.value=offsetDate(date.min,1); populate(); guests.value="4";
      button.disabled=false; button.textContent="Testreservierung senden"; fresh.hidden=true; status("");
    };
    const withTimeout = async (promise, ms) => {
      let timer;
      try {
        return await Promise.race([promise,new Promise((_, reject) => {
          timer=setTimeout(()=>reject(new Error("timeout")),ms);
        })]);
      } finally { clearTimeout(timer); }
    };
    reset(false);
    if(typeof db === "undefined" || typeof db.rpc !== "function" || !globalThis.crypto?.randomUUID) {
      button.disabled=true; status("Testfunktion nicht verfügbar. Bitte die Website über HTTPS öffnen und Supabase prüfen.","error"); return;
    }
    try {
      const saved=JSON.parse(sessionStorage.getItem(storageKey)||"null");
      if(saved && typeof saved.p_request_id==="string" && typeof saved.p_date==="string"
        && typeof saved.p_time==="string" && Number.isInteger(saved.p_guests)) {
        pending=saved; name.value=saved.p_test_name??"Testkunde"; date.value=saved.p_date; populate(saved.p_time.slice(0,5)); guests.value=String(saved.p_guests);
        lockFields(true); button.textContent="Dieselbe Anfrage erneut prüfen";
        status("Der Status der letzten Anfrage ist unklar. Prüfen Sie dieselbe Anfrage, um doppelte Einträge zu vermeiden.","wait");
      }
    } catch (_) {}
    // Restore the last acknowledged request in this browser tab.
    if(!pending) {
      try {
        const saved=JSON.parse(sessionStorage.getItem(receiptKey)||"null");
        if(saved?.payload?.p_request_id && saved.id!=null && Object.hasOwn(receiptLabels,saved.status)) {
          receipt=saved; completed=true;
          name.value=saved.payload.p_test_name??"Testkunde";
          date.value=saved.payload.p_date; populate(saved.payload.p_time.slice(0,5));
          guests.value=String(saved.payload.p_guests);
          lockFields(true);button.disabled=true;button.textContent="Testanfrage gespeichert";fresh.hidden=false;
          showReceipt();
        }
      } catch (_) {}
    }
    async function checkReceipt() {
      const current=receipt;
      if(!current||current.status!=="pending"||checking||document.hidden) return;
      checking=true;
      try {
        const {data,error}=await withTimeout(db.rpc("bonsai_get_reservation_status",{p_request_id:current.payload.p_request_id}),12000);
        if(receipt!==current) return;
        if(error||!data?.ok||String(data.id)!==String(current.id)||!Object.hasOwn(receiptLabels,data.status)) throw error||new Error("Status nicht verfügbar");
        current.status=data.status;rememberReceipt();showReceipt();
      } catch(error) {
        if(receipt===current)showReceipt(true);
      } finally {checking=false;}
    }
    // A receipt check is read-only and never creates another reservation.
    setInterval(checkReceipt,5000);
    document.addEventListener("visibilitychange",()=>{if(!document.hidden)checkReceipt();});
    checkReceipt();
    date.addEventListener("change",()=>populate());
    fresh.addEventListener("click",()=>reset());
    form.addEventListener("submit",e=>{e.preventDefault(); send();});
    button.addEventListener("click",send);

    async function send() {
      if(busy||completed) return;
      if(!pending) {
        if(!form.reportValidity()) return;
        const testName=name.value.trim();
        if(!/^[\p{L}][\p{L} _-]{0,39}$/u.test(testName)) {
          status("Bitte einen erfundenen Testnamen mit 1–40 Buchstaben, Leerzeichen, Bindestrichen oder Unterstrichen eingeben.","error"); return;
        }
        pending={p_test_name:testName,p_request_id:crypto.randomUUID(),p_date:date.value,p_time:time.value+":00",p_guests:Number(guests.value)};
        remember();
      }
      busy=true; lockFields(true); button.disabled=true; button.textContent="Anfrage wird geprüft …";
      status("Bitte warten. Ihre Testanfrage wird gespeichert oder geprüft.","wait");
      try {
        const {data,error}=await withTimeout(db.rpc(Object.hasOwn(pending,"p_test_name")?"bonsai_submit_named_reservation":"bonsai_submit_reservation",pending),12000);
        if(error) throw error;
        if(data?.ok===false) {
          forget(); lockFields(false);
          status(data.message||"Die Testanfrage wurde nicht gespeichert.","error");
          button.textContent="Testreservierung senden";
        } else if(data?.ok===true && data.id!=null) {
          completed=true;
          receipt={id:data.id,status:Object.hasOwn(receiptLabels,data.status)?data.status:"pending",payload:{...pending}};
          rememberReceipt();forget();showReceipt();
          button.textContent="Testanfrage gespeichert";fresh.hidden=false;
          checkReceipt();
        } else throw new Error("Unbekannte Antwort");
      } catch(error) {
        console.error("Test reservation:",error);
        status("Verbindung unterbrochen oder Antwort fehlt. Der Status ist unklar. Bitte dieselbe Anfrage erneut prüfen – es wird keine zweite Anfrage angelegt.","wait");
        button.textContent="Dieselbe Anfrage erneut prüfen";
      } finally {
        busy=false; button.disabled=completed;
      }
    }
  };
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",init,{once:true}); else init();
})();
