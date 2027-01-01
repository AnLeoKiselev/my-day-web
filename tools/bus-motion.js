// The feed only says which stop a bus is heading to, so on its own the dot jumps from stop to stop.
// Here it glides along the route line, taking as long as the timetable gives for that stretch.
const glides=new Map();
const secondsOf=t=>{const [h,m,sec]=String(t).split(":").map(Number);return h*3600+m*60+(sec||0)};
function glideTrack(v){
  const t=v.trip;if(!t||v.current==null)return null;
  const raw=shapes[t.shape];if(!raw||raw.length<2)return null;
  const path=raw.map(x=>({lat:Number(x[0]),lng:Number(x[1])}));
  const indices=align(t,raw,path);if(!indices)return null;
  const ci=t.stops.findIndex(x=>x.sequence===v.current);if(ci<0)return null;
  const along=[0];for(let i=1;i<path.length;i++)along.push(along[i-1]+meters(path[i-1],path[i]));
  const at=i=>{const n=Math.floor(i);return n>=along.length-1?along[along.length-1]:along[n]+(along[n+1]-along[n])*(i-n)};
  return {t,path,along,ci,lo:at(indices[Math.max(0,ci-1)]),hi:at(indices[ci]),prev:pointAt(path,indices[Math.max(0,ci-1)])};
}
function glidePoint(g,d){
  const a=g.along;let i=1;while(i<a.length-1&&a[i]<d)i++;
  const f=a[i]===a[i-1]?0:Math.max(0,Math.min(1,(d-a[i-1])/(a[i]-a[i-1])));
  return pointAt(g.path,i-1+f);
}
const glided=(g,time)=>g.from+(g.to-g.from)*Math.max(0,Math.min(1,(time-g.t0)/g.dur));
// Returns where the dot is now and where its current stretch began, or null when the route is unknown.
function glide(v){
  try{
    const track=glideTrack(v);if(!track){glides.delete(v.id);return null}
    const time=Date.now(),old=glides.get(v.id),key=track.t.shape+"|"+v.trip.stops.length+"|"+v.day;
    let g=old&&old.key===key?old:null;
    if(!g||g.ci!==track.ci||g.stopped!==!!v.stopped){
      const {t,ci,lo,hi}=track;
      let planned=ci?secondsOf(t.stops[ci].arrival)-secondsOf(t.stops[ci-1].departure):0;
      if(!(planned>=20))planned=Math.max(20,(hi-lo)/6);
      let from,to=hi,dur=planned;
      if(g){
        from=glided(g,time);
        if(from>hi+200||lo-from>600)from=lo;else if(from>hi)to=from;
      }else{
        // First sight of this bus: guess how far it is from the timetable and its delay.
        const clock=new Date(),day=clock.getHours()*3600+clock.getMinutes()*60+clock.getSeconds();
        let since=ci?(day-secondsOf(t.stops[ci-1].departure)-(Number(v.delay)||0))%86400:0;
        if(since>43200)since-=86400;if(since<-43200)since+=86400;
        const f=since>=-600&&since<=3600?Math.max(0,Math.min(1,since/planned)):.3;
        from=lo+(hi-lo)*f;dur=planned*(1-f);
      }
      if(v.stopped||!ci)dur=3;
      g={key,ci,stopped:!!v.stopped,from,to,t0:time,dur:Math.max(1,dur)*1000};
    }
    Object.assign(g,{lo:track.lo,path:track.path,along:track.along,prev:track.prev,key});
    glides.set(v.id,g);
    return {point:glidePoint(g,glided(g,time)),prev:g.prev};
  }catch(e){glides.delete(v.id);return null}
}
// The part of a line the bus has already driven is cut off, so the line starts at the dot.
let trails=[];
function trail(id,points){
  if(id==null)return;
  const parts=lines.slice(-2),g=glides.get(id);
  // Just after a stop change the dot can still be short of where the line begins: join them.
  if(g){
    const d=glided(g,Date.now()),start=glidePoint(g,g.lo);
    if(d<g.lo-5&&meters(points[0],start)<60){
      points=[glidePoint(g,d),...g.path.filter((x,i)=>g.along[i]>d&&g.along[i]<g.lo),...points];
      for(const line of parts)line.setPath(points);
    }
  }
  trails.push({id,points,parts,at:0});
}
function trimTrails(){
  for(const t of trails){
    const g=glides.get(t.id);if(!g)continue;
    const p=glidePoint(g,glided(g,Date.now())),k=Math.cos(p.lat*Math.PI/180);
    let best=null,ahead=0;
    // Only look a short way ahead, so a route that comes back along the same street is not cut early.
    for(let i=t.at;i<t.points.length-1&&ahead<=400;i++){
      const a=t.points[i],b=t.points[i+1],dx=(b.lng-a.lng)*k,dy=b.lat-a.lat,l=dx*dx+dy*dy;
      const f=l?Math.max(0,Math.min(1,((p.lng-a.lng)*k*dx+(p.lat-a.lat)*dy)/l)):0;
      const q={lat:a.lat+dy*f,lng:a.lng+(b.lng-a.lng)*f},off=meters(p,q);
      if(!best||off<best.off)best={i,q,off,f};
      ahead+=meters(a,b);
    }
    if(!best||best.off>40||(!t.at&&!best.i&&!best.f))continue;
    t.at=best.i;
    const rest=[best.q,...t.points.slice(best.i+1)];
    for(const line of t.parts)line.setPath(rest);
  }
}
function glideStep(){
  if(document.hidden)return;
  const time=Date.now();
  for(const [id,m] of busMarkers){
    const g=glides.get(id);if(!g)continue;
    const d=glided(g,time);
    if(g.shown!=null&&Math.abs(d-g.shown)<.5)continue;
    g.shown=d;m.position=glidePoint(g,d);
  }
  trimTrails();
}
