const test=require('node:test'), assert=require('node:assert/strict');
const h=require('../web/h742'), s=require('../web/sections');
test('display groups work and search without changing source categories or existing aggregate',()=>{
 const date='2027-01-01', tasks=['Личное','Работа','Поиск','Проекты'].map((section,i)=>({id:'T-'+i,section,title:'Example',due:date}));
 const data={date,tasks,review:[],done:[{id:'D',section:'Работа'}]};
 const a=s.displayProgress(data),legacy=s.progress(data);
 assert.deepEqual(a.areas.map(x=>[x.name,x.closed,x.total]),[['Личное',0,1],['Работа и поиск',1,3],['Проекты',0,1]]);
 assert.equal(a.total,legacy.total);assert.equal(a.percent,legacy.percent);
 assert.deepEqual(s.inArea(tasks,'Работа и поиск').map(t=>t.id),['T-1','T-2']);
 assert.deepEqual(tasks.map(t=>t.section),['Личное','Работа','Поиск','Проекты']);
});
test('deduplication keeps stable IDs; conflicts flagged; no input mutation',()=>{
 const task={id:'T-1',title:'Synthetic',section:'Личное'}, data={tasks:[task,task],review:[{id:'T-2',title:'Synthetic 2'}],done:[]};
 const x=h.unique(data);assert.equal(x.data.tasks.length,1);assert.equal(data.tasks.length,2);assert.deepEqual(x.collisions,[]);
 const y=h.unique({...data,review:[{...task,title:'Conflict'}]});
 assert.deepEqual(y.collisions,['T-1']);assert.equal(y.data.review.length,0);
});
test('legacy API missing decisions remains UNKNOWN, does not turn review task into pending',()=>{
 assert.deepEqual(h.decisions({tasks:[],review:[{id:'T-1',title:'Synthetic',status:'Требует сверки'}]}),{known:false,count:null,items:[]});
 assert.deepEqual(h.unknown(),{known:false,count:null});
});
test('explicit pending requests dedupe by ID and remain separate from task count',()=>{
 const ownerAction={requestId:'REQ-1',state:'PENDING',prompt:'Choose synthetic option'};
 const task={id:'T-1',section:'Работа',ownerAction:[ownerAction,ownerAction]};
 const x=h.decisions({tasks:[task],availability:{decisions:'connected'}});assert.equal(x.count,1);assert.equal(x.items[0].taskId,'T-1');
 const y=h.decisions({tasks:[task,{...task,id:'T-2'}],availability:{decisions:'connected'}});assert.equal(y.count,null);assert.equal(y.items.length,0);
});
test('literal grouped category is exclusively work and search, preserving fallback for unknown',()=>{
 const date='2027-01-01', tasks=['Личное','Работа','Поиск','Проекты','Работа и поиск','  РАБОТА И ПОИСК  ','Неизвестный'].map((section,i)=>({id:'T-'+i,section,title:'Example',due:date}));
 const buckets=['Личное','Работа и поиск','Проекты'].map(name=>s.inArea(tasks,name));
 assert.deepEqual(buckets.map(xs=>xs.map(t=>t.id)),[['T-0','T-6'],['T-1','T-2','T-4','T-5'],['T-3']]);
 const ids=buckets.flat().map(t=>t.id);
 assert.equal(ids.length,tasks.length);assert.equal(new Set(ids).size,tasks.length);
 const p=s.displayProgress({date,tasks,review:[],done:[{id:'D',section:'Работа и поиск'}]});
 assert.deepEqual(p.areas.map(x=>[x.name,x.closed,x.total]),[['Личное',0,2],['Работа и поиск',1,5],['Проекты',0,1]]);
 assert.equal(p.total,8);assert.equal(p.closed,1);
});
