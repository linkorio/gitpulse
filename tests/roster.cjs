// node tests/roster.cjs
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const script=new vm.Script(['lines','team'].map(name=>fs.readFileSync('ui/'+name+'.js','utf8')).join('\n'));

async function check(desktop){
  let csv,release;
  const delayed=new Promise(resolve=>{release=resolve});
  let host='https://gitlab.invalid/group';
  const nodes={},storage=new Map(),calls=[];
  const noop=()=>{};
  const node=()=>({click:noop,remove:noop,value:'',add:noop,setAttribute:noop,close:noop,checkValidity:()=>true,
    children:[],append(...items){this.children.push(...items)},prepend:noop,
    replaceChildren(){this.children=[]},showModal:noop,focus:noop,querySelector:node,classList:{add:noop,remove:noop},
    createTHead(){return this.head=node()},createTBody(){return this.body=node()},insertRow(){return this.row=node()}});
  const element=id=>nodes[id]??=node();
  element('year').value='2025';
  element('windowSize').value='7';
  const report={demo:false,needsTeam:true};
  const context=vm.createContext({tr:text=>text,i18n:{locale:'ru-RU',template(){},error:text=>text},
    URL:{createObjectURL(blob){csv=blob.text();return 'blob:test'}},
    document:{body:node(),getElementById:element,createElement:node,createElementNS:node},URLSearchParams,AbortController,Blob,clearTimeout,setTimeout:(fn,ms)=>ms===30000?undefined:setTimeout(fn,ms),
    glassUI:{decorate:noop,gradient:noop},projectGroups:{configure:noop,populate:noop,contains:()=>true},
    Option:class {},sessionStorage:{getItem:()=>null,removeItem:noop},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    window:desktop?{__TAURI__:{core:{invoke:async(name,args)=>{
      if(name==='save_csv'){csv=args.text;return 'demo.csv'}
      if(name==='team_host')return host;
      if(name==='lines')return delayed;
      assert.equal(name,'team');
      assert.match(args.query,/lines=lazy/);
      calls.push(args.roster);
      return report;
    }}}}:{},
    gitLabFetch:async(path,options)=>{
      if(path==='/api/team-host')return {ok:true,json:async()=>host};
      if(path.startsWith('/api/lines?'))return {ok:true,json:()=>delayed};
      assert.match(path,/lines=lazy/);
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
    {name:'org/api',id:1,days:{alex:{'2025-01-01':[2,0,0,0]}},lineJobs:[[1,1,'abc','2025-01-01','alex']],lines:{alex:{'2025-01-01':[0,0,2]}},mrOnly:11,incompleteMrs:2,unmatched:3,unmatchedAuthors:[author]},
    {name:'org/app',id:2,days:{alex:{'2025-01-01':[1,0,0,0]}},lines:{alex:{'2025-01-01':[6,2,0]}},mrOnly:7,incompleteMrs:0,unmatched:1,unmatchedAuthors:[{...author,commits:1}]}
  ]});
  const loading=nodes.refresh.onclick();
  await tick();
  assert.equal(nodes.report.hidden,false);
  assert.equal(nodes.refresh.disabled,false);
  assert.equal(nodes.export.disabled,true);
  assert.equal(nodes.people.body.row.children[2].textContent,'…');
  release({abc:[19,8]});
  await loading;
  assert.equal(nodes.export.disabled,false);
  assert.equal(nodes.report.hidden,false,nodes.error.textContent);
  assert.match(nodes.coverage.textContent,/только из MR: 18/);
  assert.match(nodes.error.textContent,/2 MR/);
  const headers=()=>nodes.people.head.row.children.map(cell=>cell.textContent);
  assert.ok(!headers().includes('Закрыл MR'));
  assert.equal(headers().length,nodes.people.body.row.children.length);
  const values=()=>nodes.people.body.row.children.map(cell=>cell.textContent);
  assert.deepEqual(values().slice(0,5),['alex',3,25,10,1]);
  assert.match(nodes.error.textContent,/без статистики строк: 1/);
  await nodes.export.onclick();
  assert.match(await csv,/"Добавлено строк";"Удалено строк";"Коммитов без статистики строк"/);
  assert.match(await csv,/"Закрыл MR"/);
  assert.match(await csv,/"alex";"3";"25";"10";"1"/);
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
  assert.deepEqual(values().slice(0,4),['alex',1,6,2]);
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
  nodes.monitor.onclick();
  await tick();
  assert.ok(headers().includes('Закрыл MR'));
  nodes.end.value='2025-01-08';
  nodes.end.onchange();
  await tick();
  assert.deepEqual(values().slice(0,6),['alex',0,1,'-1 (-100%)',0,0]);
  nodes.editTeam.onclick();
  nodes.newTeam.onclick();
  nodes.teamName.value='Support';
  nodes.rosterRows.children=[row('sam','sam@example.org')];
  submit();
  await tick();
  assert.deepEqual(Object.keys(calls.at(-1).members),['sam']);
  const teams=()=>JSON.parse(storage.get('gitpulse-roster:'+host));
  assert.deepEqual(teams().map(t=>t.name),['Support','Основная']);
  nodes.teamPicker.value='1';
  nodes.teamPicker.onchange();
  await tick();
  assert.deepEqual(Object.keys(calls.at(-1).members),['alex']);
  nodes.editTeam.onclick();
  nodes.teamName.value='support';
  submit();
  assert.match(nodes.rosterError.textContent,/уже есть/);
  nodes.resetRoster.onclick();
  await tick();
  assert.deepEqual(teams().map(t=>t.name),['Support']);
  assert.deepEqual(Object.keys(calls.at(-1).members),['sam']);
}
Promise.all([check(false),check(true)]).then(()=>console.log('OK: web, Tauri'));
