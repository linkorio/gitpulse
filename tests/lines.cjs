const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const script=new vm.Script(fs.readFileSync('ui/lines.js','utf8'));
const day='2025-01-01',period={from:day,to:day};
async function check(desktop){
  const calls=[];
  let active=0,peak=0;
  async function fetchStats(query){
    const params=new URLSearchParams(query);
    calls.push(query);
    peak=Math.max(peak,++active);
    await new Promise(resolve=>setImmediate(resolve));
    active--;
    if(params.has('page'))return {a:[3,2],b:[2,1],unrelated:[99,99]};
    if(params.get('sha')==='0')throw Error('Нет доступа');
    return {[params.get('sha')]:[1,1]};
  }
  const context=vm.createContext({URLSearchParams,
    window:desktop?{__TAURI__:{core:{invoke:(_,args)=>fetchStats(args.query)}}}:{},
    gitLabFetch:async url=>({ok:true,json:()=>fetchStats(url.split('?')[1])})});
  script.runInContext(context);
  const report={lines:{alex:{[day]:[0,0,7]},sam:{[day]:[0,0,1]}},
    lineJobs:[[1,1,'a',day,'alex'],[1,1,'b',day,'sam'],
      ...Array.from({length:6},(_,i)=>[1,null,String(i),day,'alex'])]};
  const abort=new AbortController();
  const run=signal=>context.loadLines([report],period,signal,()=>{});
  const first=run(abort.signal);
  abort.abort();
  await first;
  assert.equal(calls.length,4);
  assert.deepEqual(report.lines.alex[day],[0,0,7]);
  calls.length=0;
  await run(new AbortController().signal);
  assert.equal(peak,4);
  assert.equal(calls.length,7);
  assert.deepEqual(report.lines.alex[day],[8,7,1]);
  assert.deepEqual(report.lines.sam[day],[2,1,0]);

  calls.length=0;
  const split={lines:{[day]:[0,0,1]},lineJobs:[[1,1,'a',day,null,day,'2025-01-31']]};
  await context.loadLines([split],{from:day,to:'2025-12-31'},new AbortController().signal,()=>{});
  assert.equal(new URLSearchParams(calls[0]).get('to'),'2025-01-31');
  assert.deepEqual(split.lines[day],[3,2,0]);
}
Promise.all([check(false),check(true)]).then(()=>console.log('OK: web, Tauri'));
