// Run from the repository root with node tests/project-layout.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const script = new vm.Script(fs.readFileSync('ui/app.js','utf8'));
const saved = new Map([['gitpulse-v1', JSON.stringify({
  active:1, boards:[{widgets:['issues']},{widgets:['rate','history','rate','pipes','unknown'],interval:0}]
})]]);
const localStorage = {getItem:key=>saved.get(key)??null,setItem:(key,value)=>saved.set(key,value)};
const noop = ()=>{};
function element(){
  return {
    children:[], dataset:{}, style:{}, classList:{add:noop,remove:noop},
    setAttribute:noop, remove(){this.removed=true}, focus:noop, showModal:noop, close:noop,
    getBoundingClientRect:()=>({left:10,top:96,width:240,height:145}),
    cloneNode(deep){assert.equal(deep,true);return element()},
    append(child){this.children.push(child)},
    replaceChildren(){this.children=[]},
    prepend(grip){this.grip=grip;grip.parentElement=this},
    querySelector(selector){return selector==='.grip'?this.grip:(this.input??=element())},
    closest(){return this}, matches(){return true}
  };
}
async function openProject(){
  const nodes={};
  const get=id=>nodes[id]??=element();
  const grid=get('grid');
  get('projectSelect').value='1';
  Object.assign(grid,{
    setPointerCapture:noop, hasPointerCapture:()=>false, contains:card=>grid.children.includes(card)
  });
  Object.defineProperty(grid,'innerHTML',{set(html){
    this.children=Array.from(html.matchAll(/<article /g),element);
  }});
  const events={};
  const document={
    body:element(),getElementById:get,createElement:element,
    elementFromPoint:x=>grid.children[x],addEventListener:(key,handler)=>events[key]=handler
  };
  const context=vm.createContext({tr:text=>text,i18n:{locale:'ru-RU',template(){},error:text=>text},
    document,localStorage,innerWidth:1000,innerHeight:800,
    clearTimeout:noop,setTimeout:noop,cancelAnimationFrame:noop,requestAnimationFrame:fn=>events.frame=fn,
    window:{addEventListener:noop,__TAURI__:{core:{invoke:async()=>({projectId:1,demo:true,mrs:[],issues:[],pipes:[]})}}}
  });
  script.runInContext(context);
  await vm.runInContext('mountProject(document.getElementById,{active:true})',context);
  return {grid,get,events,body:document.body,order:()=>grid.children.map(card=>card.dataset.widget)};
}
(async()=>{
const {grid,get,events,body,order}=await openProject();
assert.deepEqual(order(),['rate','history','pipes']);
const pointer={isPrimary:true,button:0,pointerId:1,clientX:222,clientY:120};
const start=()=>grid.onpointerdown({...pointer,target:grid.children[0].grip});
const drop=()=>grid.onpointerup({...pointer,type:'pointerup',clientX:2});
start();
const ghost=body.children[0];
assert.equal(ghost.inert,true);
assert.deepEqual(ghost.style,{width:'240px',height:'145px',left:'10px',top:'96px'});
grid.onpointermove({...pointer,clientX:142,clientY:180});
events.frame();
assert.equal(ghost.style.left,'-70px');
assert.equal(ghost.style.top,'156px');
events.keydown({key:'Escape'});
assert.equal(ghost.removed,true);
drop();
assert.deepEqual(order(),['rate','history','pipes']);
start();
drop();
assert.equal(body.children[1].removed,true);
assert.deepEqual(order(),['pipes','history','rate']);
assert.deepEqual((await openProject()).order(),order());
grid.onkeydown({target:grid.children[0].grip,key:'ArrowRight',preventDefault:noop});
assert.deepEqual(order(),['history','pipes','rate']);
get('edit').onclick();
const checks=get('options').children.map(row=>row.input);
for(const box of checks){box.checked=false;box.onchange()}
assert.equal(get('saveLayout').disabled,true);
checks[1].checked=true;
checks[1].onchange();
get('form').onsubmit({preventDefault:noop});
assert.deepEqual((await openProject()).order(),['pipes']);
assert.equal(JSON.parse(saved.get('gitpulse-layout')).interval,0);
assert.equal(JSON.parse(saved.get('gitpulse-v1')).boards.length,2);
saved.set('gitpulse-layout','invalid');
assert.equal((await openProject()).order().length,7);
})();
