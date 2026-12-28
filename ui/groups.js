'use strict';
const projectGroups=(()=>{
  // A slash cannot be a GitLab namespace by itself.
  const personal='/';
  const display=path=>path===personal?tr('Личные проекты'):path.split('/').join(' / ');
  function contains(project,group){
    if(!group)return true;
    if(group===personal)return !project.group;
    return project.group===group||project.group?.startsWith(group+'/')===true;
  }
  function counts(projects){
    const paths=new Map();
    for(const project of projects){
      let path=project.group||personal;
      while(path){
        paths.set(path,(paths.get(path)||0)+1);
        const slash=path.lastIndexOf('/');
        path=slash>0?path.slice(0,slash):'';
      }
    }
    return [...paths].sort(([a],[b])=>a.localeCompare(b,i18n.locale,{numeric:true}));
  }
  function configure(projects,group,preferred=group.value){
    const paths=counts(projects);
    group.replaceChildren(new Option(tr('Все группы · ')+projects.length,''),
      ...paths.map(([path,n])=>new Option(display(path)+' · '+n,path)));
    group.value=paths.some(([path])=>path===preferred)?preferred:'';
    group.disabled=false;
  }
  function groupedOptions(visible){
    const buckets=new Map();
    for(const p of visible){
      const path=p.group||personal;
      if(!buckets.has(path)){
        const bucket=document.createElement('optgroup');
        bucket.label=display(path);
        buckets.set(path,bucket);
      }
      buckets.get(path).append(new Option(p.name,String(p.id)));
    }
    return [...buckets.values()];
  }
  function shortOptions(visible){
    const names=visible.map(p=>p.name.split('/').at(-1));
    const totals=new Map();
    for(const name of names)totals.set(name,(totals.get(name)||0)+1);
    return visible.map((p,i)=>{
      const name=names[i];
      return new Option(totals.get(name)>1?name+' · #'+p.id:name,String(p.id));
    });
  }
  function populate(projects,group,picker,preferred,allowAll){
    const visible=projects.filter(p=>contains(p,group));
    const options=group?shortOptions(visible):groupedOptions(visible);
    if(allowAll)options.unshift(new Option(tr('Все проекты · ')+visible.length,''));
    picker.replaceChildren(...options);
    const selected=visible.find(p=>String(p.id)===preferred);
    picker.value=selected?String(selected.id):allowAll?'':String(visible[0].id);
    picker.disabled=false;
    return visible.length;
  }
  return {contains,display,counts,configure,populate};
})();
