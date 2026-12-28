'use strict';
function mountProject($,view){
const esc = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const catalog = {
  mrCount: tr('Открытые MR'), issueCount: tr('Открытые задачи'), rate: tr('Успешные CI'), failures: tr('Сбои CI'),
  history: tr('История пайплайнов'), mrs: 'Merge requests', issues: tr('Задачи'), pipes: tr('Пайплайны')
};
const keys = Object.keys(catalog);
const storage='gitpulse-layout';
function readLayout(){
  try{
    const saved=JSON.parse(localStorage.getItem(storage));
    const legacy=saved?null:JSON.parse(localStorage.getItem('gitpulse-v1'));
    const source=saved??legacy?.boards?.[legacy.active];
    if(Array.isArray(source?.widgets)){
      const widgets=[...new Set(source.widgets.filter(k=>keys.includes(k)))];
      if(widgets.length)return {widgets,interval:[0,30,60,300].includes(source.interval)?source.interval:60};
    }
  }catch{}
  return {widgets:keys.slice(0,7),interval:60};
}
const layout=readLayout();
const grid=$('grid');
let data,timer,drag;
function save(){
  try{localStorage.setItem(storage,JSON.stringify(layout))}
  catch{$('layoutHint').textContent=tr('Не удалось сохранить раскладку. Изменения действуют до перезагрузки.')}
}
function render(){
  if(!data||drag)return;
  $('connection').textContent=data.demo?tr('Демо · Подключить GitLab'):'GitLab';
  grid.innerHTML=layout.widgets.map(widget).join('');
  Array.from(grid.children).forEach((card,i)=>{
    const key=layout.widgets[i];
    card.dataset.widget=key;
    const grip=document.createElement('button');
    grip.className='grip';
    grip.title=tr('Перетащите на другую карточку или используйте стрелки');
    grip.setAttribute('aria-label',tr('Переместить виджет «')+catalog[key]+tr('» стрелками'));
    grip.innerHTML='<svg width="16" height="20" viewBox="0 0 16 20" fill="currentColor" aria-hidden="true">'+
      [4,10,16].map(y=>'<circle cx="5" cy="'+y+'" r="1.6"/><circle cx="11" cy="'+y+'" r="1.6"/>').join('')+'</svg>';
    card.prepend(grip);
  });
}
function swapWidgets(first,second){
  const list=layout.widgets;
  const a=list.indexOf(first), b=list.indexOf(second);
  if(a<0||b<0||a===b)return;
  [list[a],list[b]]=[list[b],list[a]];
  $('layoutHint').textContent=tr('«')+catalog[first]+tr('» и «')+catalog[second]+tr('» поменялись местами.');
  save();
  render();
}
grid.onkeydown=e=>{
  if(!e.target.matches('.grip')||drag)return;
  const step={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[e.key];
  if(!step)return;
  e.preventDefault();
  const key=e.target.parentElement.dataset.widget;
  const index=layout.widgets.indexOf(key)+step;
  if(layout.widgets[index]){
    swapWidgets(key,layout.widgets[index]);
    grid.children[index].querySelector('.grip').focus();
  }
};
function dropTarget(x,y){
  const card=document.elementFromPoint(x,y)?.closest('article[data-widget]');
  return card&&card!==drag.card&&grid.contains(card)?card:null;
}
function preview(){
  const {x,y,ghost,offsetX,offsetY}=drag;
  const edge=52;
  if(y<edge||y>innerHeight-edge)window.scrollBy(0,y<edge?-12:12);
  ghost.style.left=(x-offsetX)+'px';
  ghost.style.top=(y-offsetY)+'px';
  const target=dropTarget(x,y);
  if(drag.target!==target){
    drag.target?.classList.remove('drop-target');
    target?.classList.add('drop-target');
    drag.target=target;
  }
  drag.frame=requestAnimationFrame(preview);
}
grid.onpointerdown=e=>{
  const grip=e.target.closest('.grip');
  if(!grip||drag||e.button!==0||!e.isPrimary)return;
  const card=grip.parentElement;
  grid.setPointerCapture(e.pointerId);
  const rect=card.getBoundingClientRect();
  const ghost=card.cloneNode(true);
  ghost.classList.add('drag-preview');
  ghost.inert=true;
  ghost.setAttribute('aria-hidden','true');
  ghost.style.width=rect.width+'px';
  ghost.style.height=rect.height+'px';
  document.body.append(ghost);
  card.classList.add('moving');
  grid.classList.add('dragging');
  drag={id:e.pointerId,card,ghost,x:e.clientX,y:e.clientY,
    offsetX:e.clientX-rect.left,offsetY:e.clientY-rect.top};
  preview();
};
grid.onpointermove=e=>{
  if(drag?.id===e.pointerId){drag.x=e.clientX;drag.y=e.clientY}
};
function finishDrag(e){
  if(!drag||e?.pointerId!==undefined&&e.pointerId!==drag.id)return;
  const {card,ghost,frame,id,target}=drag;
  const dest=e?.type==='pointerup'?dropTarget(e.clientX,e.clientY):null;
  drag=null;
  cancelAnimationFrame(frame);
  if(grid.hasPointerCapture(id))grid.releasePointerCapture(id);
  ghost.remove();
  card.classList.remove('moving');
  target?.classList.remove('drop-target');
  grid.classList.remove('dragging');
  if(dest)swapWidgets(card.dataset.widget,dest.dataset.widget);
  else render();
}
grid.onpointerup=grid.onpointercancel=grid.onlostpointercapture=finishDrag;
window.addEventListener('blur',()=>finishDrag());
document.addEventListener('keydown',e=>{if(e.key==='Escape')finishDrag()});

const icons = {
  violet:'M6 8v8 M13 5h1a4 4 0 0 1 4 4v7 M3 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0 M3 19a3 3 0 1 0 6 0 3 3 0 1 0-6 0 M15 19a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  blue:'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0 M11 12h2',
  success:'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0 M7 12l3 3 7-7',
  failed:'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0 M12 7v6 M12 16v1'
};
function widget(key) {
  const {mrs,issues,pipes}=data;
  const count=status=>pipes.filter(p=>p.status===status).length;
  const passed=count('success'), failed=count('failed'), total=passed+failed;
  const amount=list=>list.length===100?'100+':list.length;
  const metrics={
    mrCount:[amount(mrs),'violet'], issueCount:[amount(issues),'blue'],
    rate:[total?Math.round(passed*100/total)+'%':'—','success'], failures:[failed,'failed']
  };
  if(metrics[key]){
    const [value,tone]=metrics[key];
    return '<article class="stat '+tone+'"><div class="metric"><svg class="icon '+tone+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="'+icons[tone]+'"/></svg>'+catalog[key]+'</div><div class="number">'+value+'</div></article>';
  }
  if(key==='history'){
    const bars=[...pipes].reverse().map(p=>'<i class="'+statusClass(p.status)+'" title="#'+esc(p.id)+' · '+esc(p.branch)+' · '+esc(p.status)+'"></i>').join('');
    const legend=[['success',tr('Успешно'),passed],['failed',tr('Ошибка'),failed],['running',tr('В работе'),count('running')],['',tr('Прочие'),pipes.length-total-count('running')]];
    return '<article class="full"><div class="bar"><h2>'+catalog[key]+'</h2><small>'+pipes.length+tr(' запусков · новые справа →')+'</small></div>'+
      (bars?'<div class="history">'+bars+'</div><div class="legend">'+legend.map(([tone,name,n])=>'<span><b class="'+tone+'">●</b>'+name+' · '+n+'</span>').join('')+'</div>':tr('Нет запусков'))+'</article>';
  }
  const list=data[key];
  return '<article class="wide"><div class="bar"><h2>'+catalog[key]+'</h2><small>'+tr('Последние ')+Math.min(6,list.length)+'</small></div>'+
    (list.slice(0,6).map(item=>row(key,item)).join('')||'<small>'+tr('Пока пусто')+'</small>')+'</article>';
}
function statusClass(s){return ['success','failed','running'].includes(s)?s:''}
function row(key,item){
  const pipe=key==='pipes', mr=key==='mrs';
  const text=(item.draft?'Draft · ':'')+(pipe?item.branch:item.title);
  const link=typeof item.url==='string' && item.url.startsWith('https://');
  const tag=link?'<a target="_blank" rel="noopener noreferrer" href="'+esc(item.url)+'"':'<div';
  return tag+' class="row"><span class="tag '+(mr?'violet':'blue')+'">'+(mr?'!':'#')+esc(item.id)+'</span><span title="'+esc(text)+'">'+esc(text)+'</span><small class="'+statusClass(item.status)+'">'+esc(pipe?item.status:'@'+item.author)+'</small>'+(link?'</a>':'</div>');
}
function schedule(){
  clearTimeout(timer);
  if(view.active&&layout.interval) timer=setTimeout(refresh,layout.interval*1000);
}
async function request(command,project){
  if(window.__TAURI__) return window.__TAURI__.core.invoke(command,project?{project}:{});
  const response=await gitLabFetch('/api/'+command+(project?'?project='+project:''));
  const result=await response.json();
  if(!response.ok) throw Error(result.error);
  return result;
}
const picker=$('projectSelect');
const groupPicker=$('groupSelect');
let catalogProjects=[];
function fillProjects(preferred){
  const count=projectGroups.populate(catalogProjects,groupPicker.value,picker,preferred,false);
  $('projectHint').textContent=tr('Проектов: ')+count;
}
let generation=0;
async function listProjects(force){
  const {projects,demo}=await view.catalog(()=>request('projects'),force);
  $('connection').textContent=demo?tr('Демо · Подключить GitLab'):'GitLab';
  catalogProjects=projects;
  const params=new URLSearchParams(view.search);
  const linked=params.get('project');
  let saved;
  const projectKey=demo?'gitpulse-project-true':'gitpulse-project:'+await teamHost();
  try {saved=localStorage.getItem(projectKey)}catch{}
  projectGroups.configure(projects,groupPicker,params.get('group')||'');
  fillProjects(linked||saved);
  picker.dataset.key=projectKey;
}
async function refresh(force=false){
  const version=++generation;
  clearTimeout(timer);
  $('refresh').disabled=true;
  $('reloadProjects').disabled=true;
  $('error').hidden=true;
  $('sync').textContent=tr('Обновление…');
  try {
    if(picker.disabled)await listProjects(force===true);
    if(version!==generation)return;
    const project=Number(picker.value);
    const result=await request('dashboard',project);
    if(version!==generation)return;
    if(result.projectId!==project)throw Error(tr('Получены данные другого проекта'));
    data=result;
    try {localStorage.setItem(picker.dataset.key,picker.value)}catch{}
    render();
    $('error').hidden=true;
    $('sync').textContent=tr('Обновлено в ')+new Date().toLocaleTimeString(i18n.locale);
  } catch(e) {
    if(version!==generation)return;
    if(picker.disabled){
      picker.replaceChildren(new Option(tr('Список недоступен'),''));
      $('projectHint').textContent='';
    }
    $('sync').textContent=data?tr('Показаны предыдущие данные'):tr('Нет данных');
    $('error').textContent=i18n.error(e.message || String(e));
    $('error').hidden=false;
  } finally { if(version===generation){$('refresh').disabled=false; $('reloadProjects').disabled=false; schedule()} }
}
$('reloadProjects').onclick=()=>{
  picker.disabled=true;
  groupPicker.disabled=true;
  data=null;
  $('grid').replaceChildren();
  $('projectHint').textContent=tr('Загрузка проектов…');
  refresh(true);
};
groupPicker.onchange=()=>{
  fillProjects(picker.value);
  picker.onchange();
};
picker.onchange=()=>{
  data=null;
  $('grid').replaceChildren();
  const params=new URLSearchParams({project:picker.value});
  if(groupPicker.value)params.set('group',groupPicker.value);
  view.search='?'+params;
  history.replaceState(null,'',view.search);
  refresh();
};
$('refresh').onclick=refresh;
$('close').onclick=()=>$('dialog').close();

$('edit').onclick=()=>{
  const selected=new Set(layout.widgets);
  const order=[...selected,...keys.filter(k=>!selected.has(k))];
  $('interval').value=String(layout.interval);
  function validate(){
    $('saveLayout').disabled=!selected.size;
    $('selectionHint').textContent=selected.size?tr('Выбрано: ')+selected.size+tr(' из ')+keys.length:tr('Выберите хотя бы один виджет');
  }
  function options(){
    $('options').replaceChildren();
    order.forEach((key,i)=>{
      const row=document.createElement('div');
      row.className='setting';
      row.innerHTML='<label><input type="checkbox"> '+catalog[key]+'</label>';
      const check=row.querySelector('input');
      check.checked=selected.has(key);
      check.onchange=()=>{
        if(check.checked)selected.add(key);
        else selected.delete(key);
        validate();
      };
      for(const delta of [-1,1]){
        const to=i+delta;
        const btn=document.createElement('button');
        btn.type='button';
        btn.textContent=delta<0?'↑':'↓';
        btn.setAttribute('aria-label',catalog[key]+(delta<0?tr(' выше'):tr(' ниже')));
        btn.disabled=to<0||to>=order.length;
        btn.onclick=()=>{
          [order[i],order[to]]=[order[to],order[i]];
          options();
          const buttons=$('options').children[to].querySelectorAll('button');
          const next=buttons[delta<0?0:1];
          (next.disabled?buttons[delta<0?1:0]:next).focus();
        };
        row.append(btn);
      }
      $('options').append(row);
    });
  }
  options();
  validate();
  $('form').onsubmit=e=>{
    e.preventDefault();
    if(!selected.size)return;
    layout.interval=Number($('interval').value);
    layout.widgets=order.filter(k=>selected.has(k));
    save();
    render();
    schedule();
    $('dialog').close();
  };
  $('dialog').showModal();
};
view.leave=()=>{clearTimeout(timer);finishDrag()};
view.enter=search=>{
  if(search!==view.search){
    view.search=search;
    if(catalogProjects.length){
      const params=new URLSearchParams(search);
      projectGroups.configure(catalogProjects,groupPicker,params.get('group')||'');
      fillProjects(params.get('project'));
      if(data?.projectId!==Number(picker.value)){
        data=null;
        grid.replaceChildren();
        refresh();
        return;
      }
    }
  }
  if(!$('refresh').disabled)schedule();
};
return refresh();
}
