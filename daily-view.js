(() => {
  "use strict";
  // A calendar day in Dresden, not a 24-hour duration. Handles DST days too.
  const formatter=new Intl.DateTimeFormat("en-CA",{
    timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",day:"2-digit",
    hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"
  });
  const calendarParts=date=>Object.fromEntries(formatter.formatToParts(date)
    .filter(p=>p.type!=="literal").map(p=>[p.type,Number(p.value)]));
  const pad=value=>String(value).padStart(2,"0");
  const isoDate=parts=>parts.year+"-"+pad(parts.month)+"-"+pad(parts.day);
  function offsetDay(date,amount){
    const value=new Date(date+"T00:00:00Z");
    value.setUTCDate(value.getUTCDate()+amount);
    return value.toISOString().slice(0,10);
  }
  function midnight(date){
    const target=Date.parse(date+"T00:00:00Z");
    let guess=target;
    for(let i=0;i<4;i++){
      const p=calendarParts(new Date(guess));
      const localAsUtc=Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second);
      const change=target-localAsUtc;
      if(change===0)return new Date(guess).toISOString();
      guess+=change;
    }
    throw new Error("Tagesgrenze konnte nicht ermittelt werden.");
  }
  function bounds(date){
    return {date,start:midnight(date),end:midnight(offsetDay(date,1)),
      label:date.split("-").reverse().join(".")};
  }
  function today(now=new Date()){
    return bounds(isoDate(calendarParts(now)));
  }
  function filterToday(query,day=today()){
    return query.gte("created_at",day.start).lt("created_at",day.end);
  }
  window.BonsaiDaily=Object.freeze({today,bounds,filterToday});
})();
