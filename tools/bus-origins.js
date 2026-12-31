  // Both home stops serve the goal (lines 2 and 7 leave from one, 18 from both): keep every one of them.
  const walkTo=i=>position?mdist(position,{lat:net.stops[i][2],lng:net.stops[i][3]}):0;
  const homes=placeSet(PLACES.home);
  const origins_=[...byOrigin.keys()].filter(i=>i===best||(homes.has(i)&&homes.has(best))).sort((a,b)=>walkTo(a)-walkTo(b));
  const trips={},shapes={};
  // Keep the original shape and direction-specific alternatives, without mixing distance scales.
  const lineShapes=new Map();
  for(const t of net.trips){if(!t[8]||!net.shapes[t[8]])continue;const k=norm(t[7])+"|"+String(t[2]);if(!lineShapes.has(k))lineShapes.set(k,new Set());lineShapes.get(k).add(t[8])}
  const made=origins_.map(origin=>{
    const o=net.stops[origin],meds=lineMed.get(origin),list=byOrigin.get(origin).filter(x=>x.ride<=meds.get(String(x.t[0]))*1.5+600);
    const stop={id:o[0],lat:o[2],lon:o[3],name:o[1],title:place.title,rows:[],dest:[...dest].map(i=>net.stops[i][0]),anchor:place.area?{lat:place.area.lat,lng:place.area.lon}:null};
    for(const {t,a} of list){
      const [number,service,direction,headsign,idx,secs,tripId,routeId,ownShape,seq,dist]=t;
      const shapeId=ownShape;
      stop.rows.push([clock3(secs[a]),String(number),service,tripId,routeId]);
      if(trips[tripId])continue;
      // A rebuilt road line replaces the operator's alternatives: those are the ones that miss stops.
      const alternatives=String(shapeId).startsWith("road")?[]:[...(lineShapes.get(norm(routeId)+"|"+String(direction))||[])].filter(id=>id!==shapeId);
      trips[tripId]={route:routeId,number:String(number),direction:direction,headsign,service,shape:shapeId||null,alternatives,stops:idx.map((n,i)=>({id:net.stops[n][0],name:net.stops[n][1],sequence:Array.isArray(seq)?seq[i]:Number(seq)+i,lat:net.stops[n][2],lon:net.stops[n][3],arrival:clock3(secs[i]),departure:clock3(secs[i]),distance:dist?dist[i]:null}))};
      for(const id of [shapeId,...alternatives])if(id&&net.shapes[id]&&!shapes[id])shapes[id]=net.shapes[id].map((p,i)=>[p[0],p[1],i,p[2]]);
    }
    return stop;
  });
  const [stop,...more]=made;
  stop.more=more;
  return {stop,geometry:{fetched:feed.fetched,trips,shapes}};
}
