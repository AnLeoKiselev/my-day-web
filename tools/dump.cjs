const fs=require('fs'),zlib=require('zlib');const n=JSON.parse(fs.readFileSync('web/bus-net.json'));
const trips=n.trips.filter(t=>['2','7','18'].includes(String(t[0])));const used=new Set(trips.map(t=>t[8]));
n.trips=trips;for(const k of Object.keys(n.shapes))if(!used.has(k))delete n.shapes[k];
const b=zlib.gzipSync(JSON.stringify(n),{level:9}).toString('base64');console.log('BEGINNET');for(let i=0;i<b.length;i+=4000)console.log('N:'+b.slice(i,i+4000));console.log('ENDNET '+b.length);
