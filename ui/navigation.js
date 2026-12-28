'use strict';

// Each section owns its DOM and in-flight requests until the window reloads.
function startNavigation(){
  const routes=new Map([['/',mountTeam],['/person.html',mountProfile],['/project.html',mountProject]]);
  const pathOf=url=>url.pathname==='/index.html'?'/':url.pathname;
  const views=new Map();
  const connection=document.getElementById('connection');
  let current,sequence=0,listing;

  function catalog(load,force=false){
    if(!force&&listing&&Date.now()-listing.time<60000)return listing.promise;
    const entry={time:Date.now(),promise:load()};
    listing=entry;
    entry.promise.catch(()=>{if(listing===entry)listing=null});
    return entry.promise;
  }
  function viewFrom(doc,path){
    i18n.template(doc);
    const part=selector=>{
      const element=doc.querySelector(selector);
      return doc===document?element:document.importNode(element,true);
    };
    const main=part('main'),nav=part('header nav');
    const nodes=new Map([['connection',connection]]);
    for(const root of [main,nav]){
      for(const node of root.querySelectorAll('[id]'))nodes.set(node.id,node);
      if(doc!==document)glassUI.icons(root);
    }
    return {path,main,nav,title:doc.title,style:doc.body.className,
      get:id=>nodes.get(id),catalog,scroll:0,active:false};
  }
  function show(next,search){
    if(current!==next){
      if(current){
        current.scroll=window.scrollY;
        current.active=false;
        current.leave?.();
        current.nav.replaceWith(next.nav);
        current.main.replaceWith(next.main);
        document.body.className=next.style;
        document.title=next.title;
      }
      current=next;
      current.active=true;
    }
    if(!next.mounted){
      next.search=search;
      routes.get(next.path)(next.get,next);
      mountCalendar(next.main);
      next.mounted=true;
    }else next.enter?.(search);
    window.scrollTo(0,next.scroll);
  }

  const initial=pathOf(location);
  if('scrollRestoration' in history)history.scrollRestoration='manual';
  const first=viewFrom(document,initial);
  views.set(initial,first);
  show(first,location.search);
  // Only preload bundled markup. GitLab is queried on the first visit.
  const desktop=window.__TAURI__?.core;
  const templates=desktop?.invoke('page_templates');
  const pending=new Map();
  for(const path of routes.keys()){
    if(path===initial)continue;
    const html=desktop?templates.then(pages=>pages[path]):fetch(path,{redirect:'error'}).then(r=>{
      if(!r.ok)throw Error(tr('Раздел недоступен'));
      return r.text();
    });
    pending.set(path,html.then(text=>{
      const view=viewFrom(new DOMParser().parseFromString(text,'text/html'),path);
      views.set(path,view);
      return view;
    }).catch(()=>null));
  }

  async function navigate(url,push){
    const id=++sequence,path=pathOf(url);
    const next=views.get(path)||await pending.get(path);
    if(id!==sequence)return;
    if(!next){location.assign(url.href);return}
    // A plain project tab restores the last selection. Explicit team links win.
    const search=push&&!url.search?next.search||'':url.search;
    if(push){
      if(next===current&&search===current.search)return;
      history.pushState(null,'',path+search);
    }
    show(next,search);
  }
  document.querySelector('header').addEventListener('click',event=>{
    const link=event.target.closest('a[href]');
    if(!link||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    const url=new URL(link.href);
    if(url.origin!==location.origin||!routes.has(pathOf(url)))return;
    event.preventDefault();
    navigate(url,true);
  });
  window.addEventListener('popstate',()=>navigate(new URL(location.href),false));
  window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
}
startNavigation();
