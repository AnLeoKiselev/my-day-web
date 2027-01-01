"""Copy the Scriptable map (trento-transit, scripts/Trento Map.js) into web/bus-map.js.
The stop lists are replaced with values passed in by bus.js.
Usage: python3 tools/import-trento-map.py "<path to Trento Map.js>" """
import re, sys, pathlib

src = pathlib.Path(sys.argv[1]).read_text()
src = '\n'.join(line for line in src.split('\n') if not line.lstrip().startswith('//'))

def sub(old, new):
    global src
    assert old in src, old
    src = src.replace(old, new)

sub('ids:["352","260"]', 'ids:CFG.homeIds')
sub('names:["parcheggioghiaie"]},', 'ids:CFG.rinkToIds},')
sub('const RINK={ids:["3149"],names:["parcheggioghiaie"]};', 'const RINK={ids:[...CFG.rinkToIds,...CFG.rinkFromIds]};')
# «Мой день» design (variant A): own departure card, no pointless destinations, calmer approach line.
start, end = src.index('function renderList('), src.index('let selectedKey=data.selected||null;')
src = src[:start] + pathlib.Path(__file__).with_name('bus-a-list.js').read_text() + src[end:]
sub('return SWITCH.filter(([k])=>data.stops?.[k]&&(!(k==="home"||k==="F")||!isAtHome()))',
    'const p=data.position,near=(q,r)=>!!p&&!p.cached&&q.some(x=>meters(p,x)<=r);return SWITCH.filter(([k])=>data.stops?.[k]&&(!(k==="home"||k==="F")||!isAtHome())&&!(k==="hockey"&&near(data.rinkPoints||[],250))&&!(k==="center"&&near([{lat:46.0672,lng:11.1212}],700)))')
# Both home stops: departures, buses and lines are collected from each of them.
start, end = src.index('  const o=net.stops[best],meds=lineMed.get(best)'), src.index('if(net){\n  {const h=setDist')
src = src[:start] + pathlib.Path(__file__).with_name('bus-origins.js').read_text() + src[end:]
sub('for(const r of e.stop.rows){const c=', 'for(const r of [e.stop,...(e.stop.more||[])].flatMap(x=>x.rows)){const c=')
sub('function departureKey(x){',
    'let goal=s;\n'
    'function use(o){if(!o||s===o)return;s=o;rows=s.rows||[];routes=new Map(rows.map(r=>[norm(r[4]),String(r[1])]));numberRoutes=new Map();for(const [id,n] of routes){if(!numberRoutes.has(n))numberRoutes.set(n,[]);numberRoutes.get(n).push(id)}plannedCache={k:-1,v:[]};inferCache.clear()}\n'
    'function collect(list){const deps=[],seen=new Set(),all=new Map();for(const o of [goal,...(goal.more||[])]){use(o);const found=buses(list,true);for(const v of found){const old=all.get(v.id);if(!old||(old.hide&&!v.hide))all.set(v.id,v)}for(const x of departures(list,found.filter(v=>!v.hide))){const k=x.trip+"|"+x.day;if(seen.has(k))continue;seen.add(k);x.from=o;deps.push(x)}}deps.sort((a,b)=>a.eta-b.eta);return {deps,allVehicles:[...all.values()]}}\n'
    'function departureKey(x){')
sub('s=e.stop;rows=s.rows||[];selectedKey=key;', 'goal=s=e.stop;rows=s.rows||[];selectedKey=key;')
sub('const list=upList(),allVehicles=buses(list,true),vehicles=allVehicles.filter(v=>!v.hide),deps=departures(list,vehicles);',
    'const list=upList(),{deps,allVehicles}=collect(list),vehicles=allVehicles.filter(v=>!v.hide);')
sub('const ride=chosen?rideLine(chosen):null;',
    'use(chosen?chosen.from:deps[0]?.from||goal);\n  if(stopMarker){stopMarker.position={lat:s.lat,lng:s.lon};stopMarker.title=s.name}\n  const ride=chosen?rideLine(chosen):null;')
# Buses of every line stay on the map, each with its number in the line colour. Buses that cannot
# come to the stop any more (other trip, already passed) are not drawn.
sub('const visible=chosen?allVehicles.filter(v=>v.number===chosen.number):allVehicles;',
    'const visible=vehicles;')
# The map key names the onward line only while it is drawn.
sub('(ride?" · тонкая: поездка":"")', '(ride&&!(globalThis.busPrefs&&!globalThis.busPrefs.ride)?" · тонкая: поездка":"")')
sub('m.content.style.background=color(v.number);', 'm.content.textContent=v.number;m.content.style.color=textColor(v.number)||"#fff";m.content.style.background=color(v.number);')
sub('source.hidden=!(ride&&rideWhy.includes("OpenStreetMap"));', 'source.hidden=!lines.length;')
sub('≈ · © OpenStreetMap</a>', 'Линии: © OpenStreetMap</a>')
# Collapse the OSM credit after 5 seconds; an accessible (i) link retains the licence.
sub("#routeSource[hidden]{display:none}", "#routeSource[hidden]{display:none}#routeSource .route-credit-icon{display:none}#routeSource.compact:not([hidden]){width:26px;height:26px;box-sizing:border-box;display:grid;place-items:center;padding:0;border-radius:50%;font-size:15px}#routeSource.compact .route-credit-text{display:none}#routeSource.compact .route-credit-icon{display:inline}")
sub("const source=$(\"routeSource\");source.hidden=!lines.length;", "const source=$(\"routeSource\"),showSource=!!lines.length;if(showSource&&source.hidden){source.hidden=false;source.classList.remove(\"compact\");clearTimeout(source.creditTimer);source.creditTimer=setTimeout(()=>source.classList.add(\"compact\"),5000)}else if(!showSource&&!source.hidden){clearTimeout(source.creditTimer);source.hidden=true;}")
sub("title='Приблизительный путь по дорожной сети' hidden>Линии: © OpenStreetMap</a>", "title='Приблизительный путь по дорожной сети' aria-label='Источники линий: OpenStreetMap, лицензия' hidden><span class='route-credit-text'>Линии: © OpenStreetMap</span><span class='route-credit-icon' aria-hidden='true'>ⓘ</span></a>")
# Lines in the colour of the bus route.
sub('(ride?[["#fff",6,.85],[c,3,confirmed?.85:.65]]:', '(ride?[["#fff",9,.95],[c,5,1]]:')
# Walking leg along real footpaths (bus-walk.js), worked out on the phone. No path known: no line at all.
sub('function paintWalk(){',
    'let walkKey="",walkFound=null;\n'
    'function walkPath(){const p=data.position;if(!p||!s||!window.walkRoute)return null;const k=[p.lat.toFixed(5),p.lng.toFixed(5),s.id].join("|");if(k!==walkKey){walkKey=k;walkFound=window.walkRoute(window.busWalk,[p.lat,p.lng],[s.lat,s.lon])}return walkFound}\n'
    'function paintWalk(){')
sub('if(p&&s&&meters({lat:p.lat,lng:p.lng},{lat:s.lat,lng:s.lon})>=40)\n', 'const way=walkPath();\n  if(way&&meters({lat:p.lat,lng:p.lng},{lat:s.lat,lng:s.lon})>=40)\n')
sub('path:[{lat:p.lat,lng:p.lng},{lat:s.lat,lng:s.lon}]', 'path:way.points.map(q=>({lat:q[0],lng:q[1]}))')
# Buses glide between stops (bus-motion.js) instead of jumping.
sub('function busMarker(', pathlib.Path(__file__).with_name('bus-motion.js').read_text() + 'function busMarker(')
sub('let route={};\n    if(sel&&!v.hide){\n      route=routePart(v);', 'let route={};\n    const motion=glide(v);\n    if(sel&&!v.hide){\n      route=routePart(motion?{...v,lat:motion.prev.lat,lng:motion.prev.lng}:v);')
sub('const pos=sel&&route.points&&route.snapDist<=30?route.points[0]:(betweenStops(v)||{lat:v.lat,lng:v.lng});', 'const pos=motion?motion.point:sel&&route.points&&route.snapDist<=30?route.points[0]:{lat:v.lat,lng:v.lng};')
sub('for(const [id,m] of busMarkers)if(!seen.has(id)){m.map=null;busMarkers.delete(id)}', 'for(const [id,m] of busMarkers)if(!seen.has(id)){m.map=null;busMarkers.delete(id);glides.delete(id)}')
sub('function startTimers(){stopTimers();', 'let glideTimer=null;\nfunction startTimers(){stopTimers();if(!glideTimer)glideTimer=setInterval(glideStep,100);')
sub('function clearLines(){for(const l of lines)l.setMap(null);lines=[]}', 'function clearLines(){for(const l of lines)l.setMap(null);lines=[];trails=[]}')
sub('draw(route.points,color(v.number),v.confirmed&&!v.inferred);approachDrawn=true;', 'draw(route.points,color(v.number),v.confirmed&&!v.inferred);if(!approachOff())trail(v.id,route.points);approachDrawn=true;')
sub('draw(ride,color(chosen.number),!rideWhy,true);', 'draw(ride,color(chosen.number),!rideWhy,true);if(!rideOff())trail(lastPopup,ride);')
sub('paintDestination(ride);\n  const source', 'paintDestination(ride);\n  trimTrails();\n  const source')
sub('const fitSet=pts=>ride?pts.concat(ride):pts;', 'const fitSet=pts=>ride&&!(globalThis.busPrefs&&!globalThis.busPrefs.ride)?pts.concat(ride):pts;')
# The site's gear menu: 3D view, the arriving bus line and the onward line are switched there (bus.js keeps the choice).
sub('function busMarker(', 'function tiltNow(){return globalThis.busPrefs&&!globalThis.busPrefs.d3?0:45}\nconst approachOff=()=>!!globalThis.busPrefs&&!globalThis.busPrefs.approach;\nconst rideOff=()=>!!globalThis.busPrefs&&!globalThis.busPrefs.ride;\nfunction busMarker(')
sub('function drawPlanned(points,c){', 'function drawPlanned(points,c){\n  if(approachOff())return;')
sub('function draw(points,c,confirmed,ride=false){', 'function draw(points,c,confirmed,ride=false){if(ride?rideOff():approachOff())return;')
sub('map.moveCamera({zoom:Math.max(1,z-.65),tilt:45,heading:0});\n    else map.setTilt(45);', 'map.moveCamera({zoom:Math.max(1,z-.65),tilt:tiltNow(),heading:0});\n    else map.setTilt(tiltNow());')
sub('zoom:16,tilt:45,heading:0', 'zoom:16,tilt:tiltNow(),heading:0')
sub('stopMarker=marker({lat:s.lat,lng:s.lon},stopEl(),s.name);', 'stopMarker=marker({lat:s.lat,lng:s.lon},stopEl(),s.name);\n    window.busApply=()=>{map.setTilt(tiltNow());render()};')
sub('await web.loadHTML(html);', 'await web.loadHTML(html,{page,data,apiKey,css:CSS});')
out = ('// Generated by tools/import-trento-map.py. Do not edit by hand.\n'
       'window.runTrentoMap=async function(CFG,{FileManager,Keychain,Alert,Location,Timer,Request,WebView,Safari,Script,Pasteboard,DocumentPicker,args}){\n'
       + src + '\n};\n')
pathlib.Path(__file__).resolve().parent.parent.joinpath('web/bus-map.js').write_text(out)
