// node tests/navigation.cjs
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const read=name=>fs.readFileSync('ui/'+name,'utf8');
const pages={'/':read('index.html'),'/person.html':read('person.html'),'/project.html':read('project.html')};
const script=new vm.Script(read('navigation.js'));
const noop=()=>{};

async function check(desktop){
  const events={},mounts=[],loads=[],views=new Map();
  const location=new URL('http://127.0.0.1:3000/');
  const change=(_,title,path)=>{location.href=new URL(path,location).href};
  const header={addEventListener:(name,fn)=>events[name]=fn};
  function parse(html){
    const body={className:html.match(/<body class="([^"]+)"/)[1]};
    const part=source=>({
      replaceWith:noop,
      querySelectorAll:()=>Array.from(source.matchAll(/\bid="([^"]+)"/g),m=>({id:m[1]}))
    });
    const main=part(html.split('<main')[1]),nav=part(html.split('<nav')[1].split('</nav>')[0]);
    return {body,title:body.className,querySelector:s=>s==='header'?header:s==='main'?main:nav};
  }
  const document={...parse(pages['/']),getElementById:()=>({}),importNode:e=>e};
  function mount(get,view){
    mounts.push(view.path);
    views.set(view.path,view);
    assert.ok(get('grid')&&get('connection'));
    if(view.path==='/')assert.ok(get('projectLink'));
    else view.catalog(async()=>{loads.push('catalog');return {}});
    view.enter=search=>{view.search=search};
  }
  const window={scrollY:0,scrollTo:noop,addEventListener:(name,fn)=>events[name]=fn};
  if(desktop)window.__TAURI__={core:{invoke:async name=>{assert.equal(name,'page_templates');return pages}}};
  script.runInNewContext({tr:text=>text,i18n:{locale:'ru-RU',template(){},error:text=>text},
    window,document,URL,location,history:{pushState:change},glassUI:{icons:noop},
    DOMParser:class{parseFromString(html){return parse(html)}},
    fetch:async path=>({ok:true,text:async()=>pages[path]}),
    mountCalendar:noop,mountTeam:mount,mountProfile:mount,mountProject:mount
  });
  const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
  await tick();
  assert.deepEqual(mounts,['/']);
  function click(path){
    const href=new URL(path,location).href;
    events.click({target:{closest:()=>({href})},button:0,preventDefault:noop});
    assert.equal(location.pathname,new URL(href).pathname);
  }
  click('/person.html');
  const profile=views.get('/person.html');
  profile.get('login').value='alex';
  click('/project.html?project=2');
  assert.equal(views.get('/project.html').search,'?project=2');
  assert.equal(profile.active,false);
  click('/');
  click('/person.html');
  assert.equal(profile.get('login').value,'alex');
  assert.equal(profile.active,true);
  click('/project.html');
  assert.equal(location.search,'?project=2');
  location.pathname='/';
  location.search='';
  events.popstate();
  assert.equal(views.get('/').active,true);
  assert.deepEqual(mounts,['/','/person.html','/project.html']);
  assert.deepEqual(loads,['catalog']);
  await profile.catalog(async()=>loads.push('reload'),true);
  assert.deepEqual(loads,['catalog','reload']);
}
Promise.all([check(false),check(true)]).then(()=>console.log('OK: web, Tauri'));
