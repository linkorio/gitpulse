// node tests/profile.cjs
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const scripts=['i18n','lines','groups','activity'].map(name=>new vm.Script(fs.readFileSync('ui/'+name+'.js','utf8')));
const projects=[{id:1,name:'org/tools/api',group:'org/tools'},{id:2,name:'org/web',group:'org'}];
const noop=()=>{};
function element(){
  return {value:'',children:[],options:[{},{}],classList:{add:noop,remove:noop},setAttribute:noop,
    append(...items){this.children.push(...items);this.firstChild=this.children[0]},
    replaceChildren(...items){this.children=[];this.append(...items)}};
}
async function check(desktop,en){
  const nodes={},node=id=>nodes[id]??=element();
  node('period').value='30';
  const queries=[];
  let release;
  const delayed=new Promise(resolve=>{release=resolve});
  function answer(method,query){
    if(method==='projects')return {projects};
    if(method==='lines')return delayed;
    assert.equal(method,'activity');
    const params=new URLSearchParams(query);
    assert.equal(params.get('lines'),'lazy');
    queries.push(params);
    const day=params.get('to');
    return {lineJobs:[[1,1,"abc",day,null]],days:{[day]:[2,0,0,0]},lines:{[day]:[0,0,2]},user:'alex',project:'test',projectCount:2,hasEmail:true,skipped:['test/skipped'],mrOnly:17,incompleteMrs:2};
  }
  const context=vm.createContext({localStorage:{getItem:()=>en?'en':'ru'},
    document:{getElementById:node,createElement:element},
    window:desktop?{__TAURI__:{core:{invoke:(name,args)=>answer(name,args.query)}}}:{},
    gitLabFetch:async url=>{
      const [method,query]=url.slice(5).split('?');
      return {ok:true,json:async()=>answer(method,query)};
    },
    Option:class {},URLSearchParams,AbortController,glassUI:{decorate:noop}
  });
  scripts.forEach(script=>script.runInContext(context));
  vm.runInContext('mountProfile(document.getElementById,{catalog:load=>load()})',context);
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(queries[0].has('project'),false);
  assert.equal(queries[0].has('group'),false);
  assert.equal(nodes.results.hidden,false,nodes.error.textContent);
  assert.match(nodes.error.textContent,/test\/skipped/);
  assert.match(nodes.error.textContent,/2 MR/);
  assert.match(nodes.status.textContent,en?/only in MRs: 17/:/только из MR: 17/);
  assert.match(nodes.lineTotals.textContent,en?/Loading line stats/:/Загружаем строки/);
  assert.equal(nodes.apply.disabled,false);
  release({abc:[31,7]});
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.match(nodes.lineTotals.textContent,en?/Lines added: 31\* · Lines deleted: 7\*/:/Добавлено строк: 31\* · Удалено строк: 7\*/);
  assert.match(nodes.summary.textContent,en?/Actions: 2 · Active days: 1/:/Действий: 2 · Активных дней: 1/);
  assert.match(nodes.day.children.at(-1).textContent,en?/Lines deleted: 7/:/Удалено строк: 7/);
  assert.equal(nodes.rows.children[0].children.at(-1).textContent,'7*');
  nodes.profileProject.value='2';
  nodes.profileGroup.value='org/tools';
  nodes.profileGroup.onchange();
  assert.equal(nodes.profileProject.value,'');
  await nodes.filters.onsubmit();
  assert.equal(queries.at(-1).get('group'),'org/tools');
  assert.equal(queries.at(-1).has('project'),false);
  nodes.profileProject.value='1';
  nodes.profileProject.onchange();
  await nodes.filters.onsubmit();
  assert.equal(queries.at(-1).get('project'),'1');
  assert.equal(nodes.results.hidden,false);
}
Promise.all([check(false,false),check(true,false),check(false,true),check(true,true)]).then(()=>console.log('OK: web, Tauri'));
