// node tests/roster.cjs
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const script=new vm.Script(fs.readFileSync('ui/team.js','utf8'));

async function check(desktop){
  const nodes={},storage=new Map(),calls=[];
  const noop=()=>{};
  const element=id=>nodes[id]??={value:'',add:noop,setAttribute:noop,close:noop,checkValidity:()=>true};
  element('year').value='2025';
  element('windowSize').value='7';
  const report={demo:false,needsTeam:true};
  const context=vm.createContext({
    document:{getElementById:element},URLSearchParams,AbortController,Blob,clearTimeout,setTimeout,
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
}
Promise.all([check(false),check(true)]).then(()=>console.log('OK: web, Tauri'));
