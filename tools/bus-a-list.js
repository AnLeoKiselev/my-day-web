function renderList(list,vehicles){
  const box=$("departures"),hero=$("hero");box.replaceChildren();hero.replaceChildren();
  if(!list.length){hero.append(el("div","empty","Нет ближайших рейсов"));return}
  const day=t=>{const p=romeParts(t*1000);return p.year*10000+p.month*100+p.day},today=day(now());
  const tomorrow=x=>day(x.eta)>today?"завтра":"";
  const badge=x=>{const n=el("span","number",x.number);n.style.background=color(x.number);const tc=textColor(x.number);if(tc)n.style.color=tc;return n};
  const pick=(node,x)=>{node.setAttribute("role","button");node.style.cursor="pointer";node.onclick=()=>selectedDeparture===departureKey(x)?closePanel():showDeparture(x,vehicles)};
  const x=list[0];use(x.from);
  const status=arrivalStatus(x,vehicles),left=x.eta-now(),far=left>=3600;
  const card=el("div","next"),who=el("div","who");
  const straight=data.position?meters({lat:data.position.lat,lng:data.position.lng},{lat:s.lat,lng:s.lon}):NaN,way=walkPath();
  const d=straight>=40&&way?way.meters:straight;
  who.append(el("b","",s.title),el("small","","от "+s.name),el("small","",d>=40?Math.max(1,Math.round((way?d:d*1.3)/80))+" мин пешком":d>=0?"вы на остановке":""));
  const bottom=el("div","when"),big=el("div","big");
  if(!status.dynamic)big.append(el("span","word",status.timer));
  else if(far)big.append(el("span","",clock(x.eta)));
  else if(left<=45)big.append(el("span","word","сейчас"));
  else big.append(el("span","",String(Math.max(1,Math.round(left/60)))),el("small","","мин"));
  const live=!!(x.live&&!x.phantom);
  const v=vehicleFor(x,vehicles),away=v&&v.confirmed&&v.current!=null&&v.targetSequence!=null?Number(v.targetSequence)-Number(v.current):NaN;
  const words=away===1?"остановка":away>=2&&away<=4?"остановки":"остановок";
  const side=el("div",live?"side live":"side",live&&away>0&&away<30?"◉ "+away+" "+words+" до вас":live?"◉ в реальном времени":[status.note,far?tomorrow(x):""].filter(Boolean).join(" · "));
  bottom.append(big,side);card.append(badge(x),who,bottom);pick(card,x);hero.append(card);
  // Every line that goes there is shown at least once, then the soonest of the rest.
  const rest=list.slice(1),later=rest.slice(0,3);
  for(const y of rest)if(y.number!==x.number&&!later.some(z=>z.number===y.number))later.push(y);
  if(!later.length)return;
  later.sort((a,b)=>a.eta-b.eta);
  const then=el("div","then");
  for(const y of later){
    const wait=y.eta-now(),item=el("span","after");
    item.append(badge(y),el("span","",wait>=3600?clock(y.eta):Math.max(0,Math.round(wait/60))+" мин"));
    pick(item,y);then.append(item);
  }
  box.append(then);
}
