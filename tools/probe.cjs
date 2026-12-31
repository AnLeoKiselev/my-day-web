const fs=require('fs');const net=JSON.parse(fs.readFileSync('web/bus-net.json'));
const R=Math.PI/180,m=(a,b)=>6371000*Math.hypot((a[1]-b[1])*R*Math.cos((a[0]+b[0])*R/2),(a[0]-b[0])*R);
function seg(p,a,b){const c=Math.cos(p[0]*R),dx=(b[1]-a[1])*c,dy=b[0]-a[0];let f=((p[1]-a[1])*c*dx+(p[0]-a[0])*dy)/(dx*dx+dy*dy||1);f=Math.max(0,Math.min(1,f));return m(p,[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f])}
const seen=new Set();
for(const t of net.trips){const ids=t[4].map(i=>String(net.stops[i][0]));
 for(const o of ['352','260','3149']){const a=ids.indexOf(o);if(a<0||!['2','7','18'].includes(String(t[0])))continue;const k=o+' '+t[0]+' d'+t[2]+' '+t[8];if(seen.has(k))continue;seen.add(k);
  const sh=net.shapes[t[8]]||[];const off=t[4].map(i=>{const s=net.stops[i];let d=1e9;for(let j=0;j<sh.length-1;j++)d=Math.min(d,seg([s[2],s[3]],sh[j],sh[j+1]));return Math.round(d)});
  console.log('== '+k+' '+net.stops[t[4][0]][1]+' -> '+net.stops[t[4].at(-1)][1]+' stopIndex '+a+'/'+t[4].length+' shapePts '+sh.length+' off '+off.join(','));
  console.log('  dist stops',(t[10]||[]).slice(Math.max(0,a-2),a+3).join(' '),'shape end',sh.at(-1)?.[2]);
  const s=net.stops[t[4][a]];let best=1e9,bi=0;for(let j=0;j<sh.length-1;j++){const d=seg([s[2],s[3]],sh[j],sh[j+1]);if(d<best){best=d;bi=j}}
  console.log('  near origin',s[1],s[2],s[3],'off',Math.round(best),'pts',JSON.stringify(sh.slice(Math.max(0,bi-3),bi+5).map(p=>[p[0],p[1],p[2]])));
 }}
