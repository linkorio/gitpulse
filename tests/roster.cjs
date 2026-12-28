// node tests/roster.cjs
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const script=new vm.Script(fs.readFileSync('ui/team.js','utf8'));

async function check(desktop){
  const nodes={},storage=new Map(),calls=[];
  const noop=()=>{};
  const node=()=>({value:'',add:noop,setAttribute:noop,close:noop,checkValidity:()=>true,
    append:noop,prepend:noop,replaceChildren:noop,classList:{add:noop,remove:noop},
    createTHead:node,createTBody:node,insertRow:node});
  const element=id=>nodes[id]??=node();
  element('year').value='2025';
  element('windowSize').value='7';
  const report={demo:false,needsTeam:true};
  const context=vm.createContext({
    document:{getElementById:element,createElement:node,createElementNS:node},URLSearchParams,AbortController,Blob,clearTimeout,setTimeout,
    glassUI:{decorate:noop,gradient:noop},projectGroups:{configure:noop,populate:noop,contains:()=>true},
    Option:class {},sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    window:desktop?{__TAURI__:{core:{invoke:async(name,args)=>{
      assert.equal(name,'team');
      calls.push(args.roster);
      return report;
    }}}}:{},
    gitLabFetch:async(path,options)=>{
      assert.ok(path.startsWith('/api/team?')&&!path.includes('@'));
      if(options.body)assert.equal(options.method,'POST');
      calls.push(options.body?JSON.parse(options.body):null);
      return {ok:true,json:async()=>report};
    }
  });
  script.runInContext(context);
  vm.runInContext('mountTeam(document.getElementById,{active:true})',context);
  const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
  await tick();
  assert.equal(nodes.setupTeam.hidden,false);
  assert.equal(calls[0],null);
  const row=(...values)=>({querySelectorAll:()=>values.map(value=>({value}))});
  const rows=[row('@Alex','a@example.org, alias@example.org'),row('sam','A@example.org')];
  element('rosterRows').children=rows;
  const submit=()=>nodes.rosterForm.onsubmit({preventDefault:noop});
  submit();
  assert.match(nodes.rosterError.textContent,/несколько раз/);
  assert.equal(storage.size,0);
  rows.pop();
  submit();
  await tick();
  assert.equal(calls.at(-1).members.alex.join(','),'a@example.org,alias@example.org');
  nodes.monitor.onclick();
  await tick();
  assert.equal(calls.at(-1).members.alex.length,2);
  nodes.resetRoster.onclick();
  await tick();
  assert.equal(calls.at(-1),null);
  Object.assign(report,{needsTeam:false,members:['alex'],projects:[
    {name:'org/api',id:1,days:{},mrOnly:11,incompleteMrs:2,unmatched:0},
    {name:'org/app',id:2,days:{},mrOnly:7,incompleteMrs:0,unmatched:1}
  ]});
  await nodes.refresh.onclick();
  assert.equal(nodes.report.hidden,false,nodes.error.textContent);
  assert.match(nodes.coverage.textContent,/только из MR: 18/);
  assert.match(nodes.error.textContent,/2 MR/);
  nodes.scope.value='2';
  nodes.scope.onchange();
  assert.equal(nodes.error.hidden,true);
  assert.match(nodes.coverage.textContent,/только из MR: 7/);
}
Promise.all([check(false),check(true)]).then(()=>console.log('OK: web, Tauri'));
