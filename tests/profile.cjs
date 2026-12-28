// node tests/profile.cjs
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const scripts=['groups','activity'].map(name=>new vm.Script(fs.readFileSync('ui/'+name+'.js','utf8')));
const projects=[{id:1,name:'org/tools/api',group:'org/tools'},{id:2,name:'org/web',group:'org'}];
const noop=()=>{};
function element(){
  return {value:'',children:[],options:[{},{}],classList:{add:noop,remove:noop},setAttribute:noop,
    append(...items){this.children.push(...items);this.firstChild=this.children[0]},
    replaceChildren(...items){this.children=[];this.append(...items)}};
}
async function check(desktop){
  const nodes={},node=id=>nodes[id]??=element();
  node('period').value='30';
  const queries=[];
  function answer(method,query){
    if(method==='projects')return {projects};
    assert.equal(method,'activity');
    const params=new URLSearchParams(query);
    queries.push(params);
    return {days:{},user:'alex',project:'test',projectCount:2,hasEmail:true,skipped:['test/skipped'],mrOnly:17,incompleteMrs:2};
  }
  const context=vm.createContext({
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
  assert.match(nodes.status.textContent,/только из MR: 17/);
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
Promise.all([check(false),check(true)]).then(()=>console.log('OK: web, Tauri'));
