// node tests/roster.cjs
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const script=new vm.Script(fs.readFileSync('ui/team.js','utf8'));

async function check(desktop){
  let host='https://gitlab.invalid/group';
  const nodes={},storage=new Map(),calls=[];
  const noop=()=>{};
  const node=()=>({value:'',add:noop,setAttribute:noop,close:noop,checkValidity:()=>true,
    children:[],append(...items){this.children.push(...items)},prepend:noop,
    replaceChildren(){this.children=[]},showModal:noop,focus:noop,querySelector:node,classList:{add:noop,remove:noop},
    createTHead:node,createTBody:node,insertRow:node});
  const element=id=>nodes[id]??=node();
  element('year').value='2025';
  element('windowSize').value='7';
  const report={demo:false,needsTeam:true};
  const context=vm.createContext({
    document:{getElementById:element,createElement:node,createElementNS:node},URLSearchParams,AbortController,Blob,clearTimeout,setTimeout,
    glassUI:{decorate:noop,gradient:noop},projectGroups:{configure:noop,populate:noop,contains:()=>true},
    Option:class {},sessionStorage:{getItem:()=>null,removeItem:noop},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    window:desktop?{__TAURI__:{core:{invoke:async(name,args)=>{
      if(name==='team_host')return host;
      assert.equal(name,'team');
      calls.push(args.roster);
      return report;
    }}}}:{},
    gitLabFetch:async(path,options)=>{
      if(path==='/api/team-host')return {ok:true,json:async()=>host};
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
  const reopen=async()=>{
    vm.runInContext('mountTeam(document.getElementById,{active:true})',context);
    await tick();
  };
  const original=host;
  host='https://gitlab.invalid/other';
  await reopen();
  assert.equal(calls.at(-1),null);
  storage.set('gitpulse-roster:'+host,'broken');
  await reopen();
  assert.equal(calls.at(-1),null);
  host=original;
  await reopen();
  assert.equal(calls.at(-1).members.alex.length,2);
  nodes.resetRoster.onclick();
  await tick();
  assert.equal(calls.at(-1),null);
  assert.ok(!storage.has('gitpulse-roster:'+host));
  await reopen();
  assert.equal(calls.at(-1),null);
  element('memberRow').content={firstElementChild:{cloneNode(){
    const inputs=[node(),node()];
    return {...node(),querySelectorAll:()=>inputs,querySelector:s=>s==='button'?node():inputs[0]};
  }}};
  const author={email:'extra@example.org',names:['Ada','<img>'],commits:3};
  Object.assign(report,{needsTeam:false,members:['alex'],projects:[
    {name:'org/api',id:1,days:{},mrOnly:11,incompleteMrs:2,unmatched:3,unmatchedAuthors:[author]},
    {name:'org/app',id:2,days:{},mrOnly:7,incompleteMrs:0,unmatched:1,unmatchedAuthors:[{...author,commits:1}]}
  ]});
  await nodes.refresh.onclick();
  assert.equal(nodes.report.hidden,false,nodes.error.textContent);
  assert.match(nodes.coverage.textContent,/только из MR: 18/);
  assert.match(nodes.error.textContent,/2 MR/);
  const choose=()=>{
    const select=nodes.authorList.children[0].children[1];
    select.value='0';
    select.onchange();
  };
  nodes.reviewAuthors.onclick();
  assert.equal(nodes.authorList.children.length,1);
  const info=nodes.authorList.children[0].children[0];
  assert.equal(info.children[0].textContent,'Ada · <img>');
  assert.equal(info.children[2].textContent,'Коммитов: 4');
  choose();
  nodes.cancelRoster.onclick();
  assert.ok(!storage.has('gitpulse-roster:'+host));
  nodes.scope.value='2';
  nodes.scope.onchange();
  assert.equal(nodes.error.hidden,true);
  assert.match(nodes.coverage.textContent,/только из MR: 7/);
  nodes.reviewAuthors.onclick();
  assert.equal(nodes.authorList.children[0].children[0].children[2].textContent,'Коммитов: 1');
  choose();
  submit();
  await tick();
  assert.equal(calls.at(-1).aliases.alex.join(','),author.email);
  assert.equal(calls.at(-1).members,undefined);
  storage.set('gitpulse-roster:'+host,JSON.stringify({members:{alex:['a@example.org']}}));
  await nodes.refresh.onclick();
  nodes.editTeam.onclick();
  choose();
  submit();
  await tick();
  assert.equal(calls.at(-1).members.alex.join(','),'a@example.org,extra@example.org');
}
Promise.all([check(false),check(true)]).then(()=>console.log('OK: web, Tauri'));
