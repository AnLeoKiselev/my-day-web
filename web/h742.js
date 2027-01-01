(function(root){
  'use strict';
  const RADAR_URL='https://docs.google.com/spreadsheets/d/18VXhuBoR5qENyRHcLQjJVrn6y7XaIp37f8axThdFJrg/edit#gid=20270101';
  const MAIL_TEST_URL='https://script.google.com/macros/s/AKfycbwmGjVjN19SPy5tElC4tB6v1EUg-rim5fPWuL3uMrVMCsEObg6QIqSF8hPzv7MBcgHk0w/exec';
  const validId=id=>typeof id==='string'&&id.trim()!==''; 
  function unique(data) {
    const ids=new Map(), collisions=[];
    const filtered={...data};
    for (const key of ['tasks','review','done']) {
      if(!Array.isArray(data[key])) continue;
      filtered[key]=data[key].filter(t=>{
        if(!t||!validId(t.id)) return true;
        if(!ids.has(t.id)){ids.set(t.id,{key,t});return true;}
        if(ids.get(t.id).key!==key || JSON.stringify(ids.get(t.id).t)!==JSON.stringify(t)) collisions.push(t.id);
        return false;
      });
    }
    return {data:filtered,collisions:[...new Set(collisions)]};
  }
  function decisions(data){
    const tasks=[...(data.tasks||[]), ...(data.review||[])];
    const byId=new Map(), conflicts=new Set();
    let known=data.availability?.decisions==='connected';
    for (const task of tasks) {
      if(!Array.isArray(task.ownerAction)&&!(task.ownerAction&&typeof task.ownerAction==='object'))continue;
      for(const req of [].concat(task.ownerAction)) {
        if(req?.state==='NONE')continue;
        if(!validId(req?.requestId)||!validId(task.id)||!['PENDING','RESOLVED'].includes(req.state)||typeof req.prompt!=='string'||!req.prompt.trim()){known=false;continue;}
        const entry={requestId:req.requestId,taskId:task.id,state:req.state,prompt:req.prompt,section:task.section};
        if(byId.has(req.requestId)&&JSON.stringify(byId.get(req.requestId))!==JSON.stringify(entry)){known=false;conflicts.add(req.requestId);}
        else byId.set(req.requestId,entry);
      }
    }
    const items=[...byId.values()].filter(r=>r.state==='PENDING'&&!conflicts.has(r.requestId));
    return {known, count:known?items.length:null, items};
  }
  // Existing Apps Script does not offer a verified live approval/send queue or Radar method.
  const unknown=()=>({known:false,count:null});
  const api={RADAR_URL,MAIL_TEST_URL,unique,decisions,unknown};
  if(typeof module!=='undefined')module.exports=api;else root.MyDayH742=api;
})(typeof globalThis!=='undefined'?globalThis:this);
