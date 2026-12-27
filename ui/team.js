'use strict';
const DAY=86400000;
const iso=t=>new Date(t).toISOString().slice(0,10);
const today=()=>iso(Date.now());
const months=['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек'];
const titles=['Коммиты','Создано MR','Слито MR','Закрыто без слияния'];
const zero=()=>[0,0,0,0];
const add=(a,b)=>b.forEach((v,i)=>a[i]+=v);
function range(year,days,end){
  if(!days){
    const from=year+'-01-01',to=year+'-12-31';
    return {from,start:from,to:to>today()?today():to,days:0};
  }
  const back=n=>iso(Date.parse(end)-n*DAY);
  return {from:back(2*days-1),start:back(days-1),previousEnd:back(days),to:end,days};
}
function leaders(entries){
  const max=Math.max(0,...entries.map(([,n])=>n));
  return max?entries.filter(([,n])=>n===max).map(([name])=>name).join(', ')+' · '+max:'—';
}
function aggregate(data,period,scope,group=''){
  const projects=data.projects.filter(p=>projectGroups.contains(p,group)&&(!scope||String(p.id)===scope));
  const overall=zero(),before=zero(),trend=new Map();
  const monthly=!period.days;
  const bucket=date=>monthly?date.slice(0,7):date;
  for(let t=Date.parse(period.start);t<=Date.parse(period.to);t+=DAY)trend.set(bucket(iso(t)),zero());
  const rows=data.members.map(login=>{
    const totals=zero(),previous=zero(),byProject=[],byMonth=new Map(),active=new Set();
    for(const project of projects){
      let commits=0;
      for(const [date,values] of Object.entries(project.days[login]||{})){
        if(date<period.from||date>period.to)continue;
        if(date<period.start){add(previous,values);continue}
        add(totals,values);
        add(trend.get(bucket(date)),values);
        commits+=values[0];
        const m=months[Number(date.slice(5,7))-1];
        byMonth.set(m,(byMonth.get(m)||0)+values[0]);
        if(values.some(Boolean))active.add(date);
      }
      byProject.push([project.name,commits]);
    }
    add(overall,totals);add(before,previous);
    return {login,totals,previous,byProject,active:active.size,peak:leaders([...byMonth]),main:leaders(byProject)};
  });
  return {projects,rows,overall,before,trend};
}

const $=id=>document.getElementById(id);
function el(tag,text='',cls=''){
  const node=document.createElement(tag);
  node.textContent=text;
  node.className=cls;
  return node;
}
function delta(n,old){
  const diff=n-old;
  return (diff>0?'+':'')+diff+(old?' ('+(diff>0?'+':'')+Math.round(diff*100/old)+'%)':'');
}
let monitoring=false,data,period,summary,scheduled,request=0,controller;
const tables=[];
function makeTable(id,headers,rows,highlight=false){
  const table=$(id);
  table.replaceChildren();
  const head=table.createTHead().insertRow();
  headers.forEach(h=>head.append(el('th',h)));
  const body=table.createTBody();
  for(const row of rows){
    const tr=body.insertRow();
    row.forEach((v,i)=>{
      const cell=el('td',v);
      if(i===0){
        const avatar=el('span',v.slice(0,1).toUpperCase(),'avatar tone'+(v.charCodeAt(0)%4));
        avatar.setAttribute('aria-hidden','true');
        cell.prepend(avatar);
      }
      if(highlight && i>0 && i<row.length-1 && v){
        const share=v/row.at(-1);
        cell.className=share>=0.5?'shareHigh':share>=0.2?'shareMid':'shareLow';
        cell.title=Math.round(share*100)+'%';
      }
      tr.append(cell);
    });
  }
  tables.push([headers,...rows]);
}
function drawChart(){
  const metric=Number($('metric').value);
  const entries=[...summary.trend].map(([key,v])=>[key,v[metric]]);
  const max=Math.max(1,...entries.map(([,v])=>v));
  $('chartTitle').textContent=monitoring?'По дням':'По месяцам';
  const label=key=>monitoring?key.slice(5).split('-').reverse().join('.'):months[Number(key.slice(5))-1];
  $('peak').textContent='Максимум · '+leaders(entries.map(([k,n])=>[label(k),n]));
  const chart=$('chart');
  chart.replaceChildren();
  entries.forEach(([key,v],i)=>{
    const bar=el('div','','column');
    bar.title=label(key)+' · '+titles[metric]+' · '+v;
    if(v===max)bar.classList.add('peak');
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 40 112');
    svg.setAttribute('preserveAspectRatio','none');
    const rect=document.createElementNS(svg.namespaceURI,'rect');
    const height=Math.max(1,v*110/max);
    for(const [k,n] of Object.entries({width:40,height,y:112-height,rx:Math.min(height/2,4)}))rect.setAttribute(k,n);
    const id='bar-'+i;
    svg.append(glassUI.gradient(id,[['currentColor',1],['currentColor',.35]]));
    rect.setAttribute('fill',v?'url(#'+id+')':'var(--line)');
    rect.setAttribute('stroke','currentColor');
    rect.setAttribute('stroke-opacity',.5);
    svg.append(rect);
    bar.append(el('b',v),svg,el('small',label(key)));
    chart.append(bar);
  });
}
function render(){
  const group=$('groupSelect').value;
  summary=aggregate(data,period,$('scope').value,group);
  const {projects,rows,overall,before}=summary;
  const params=new URLSearchParams();
  if(group)params.set('group',group);
  if($('scope').value)params.set('project',$('scope').value);
  $('projectLink').href='/project.html'+(params.toString()?'?'+params:'');
  $('grid').replaceChildren();
  titles.forEach((title,i)=>{
    const card=el('article');
    card.append(el('span',title,'metric'),el('div',overall[i].toLocaleString('ru-RU'),'number'));
    glassUI.decorate(card,i,[...summary.trend.values()].map(bucket=>bucket[i]));
    if(monitoring)card.append(el('small',delta(overall[i],before[i])+' к прошлому периоду'));
    $('grid').append(card);
  });
  drawChart();
  tables.length=0;
  $('matrixTitle').textContent=monitoring?'Динамика участников':'Участники команды';
  $('matrixNote').textContent=monitoring?'Изменение числа коммитов к периоду '+period.from+' — '+period.previousEnd:'Основной проект и пиковый месяц определены по числу коммитов';
  const headers=monitoring?['Участник','Коммиты','Ранее','Изменение','Активных дней','Создал MR','Слил MR','Закрыл MR']:
    ['Участник','Коммиты','Основной проект','Пиковый месяц','Активных дней','Создал MR','Слил MR','Закрыл MR'];
  makeTable('people',headers,rows.map(r=>[r.login,r.totals[0],...(monitoring?[r.previous[0],delta(r.totals[0],r.previous[0])]:[r.main,r.peak]),r.active,...r.totals.slice(1)]));
  makeTable('projects',['Участник',...projects.map(p=>p.name),'Всего'],rows.map(r=>[r.login,...r.byProject.map(([,n])=>n),r.totals[0]]),true);
  tables.push([['Период',...titles],...[...summary.trend].map(([k,v])=>[k,...v])]);
  const missing=projects.reduce((n,p)=>n+p.unmatched,0);
  $('coverage').textContent='Вне списка команды: '+missing+' коммитов за '+period.from+' — '+period.to+'. Они исключены из итогов.';
  $('report').hidden=false;
  $('export').disabled=exporting;
}
function schedule(){
  clearTimeout(scheduled);
  const minutes=Number($('auto').value);
  if(monitoring&&minutes)scheduled=setTimeout(()=>{
    refresh();
  },minutes*60000);
}
let rolling=true;
async function refresh(){
  clearTimeout(scheduled);
  const id=++request;
  controller?.abort();
  controller=new AbortController();
  $('error').hidden=true;
  $('report').hidden=true;
  $('export').disabled=true;
  $('status').textContent='Собираем данные проектов…';
  $('refresh').disabled=true;
  try{
    $('end').max=today();
    if(rolling)$('end').value=today();
    if(monitoring&&!$('end').checkValidity())throw Error('Проверьте конечную дату');
    const next=range($('year').value,monitoring?Number($('windowSize').value):0,$('end').value);
    const query=new URLSearchParams({from:next.from,to:next.to}).toString();
    let result;
    if(window.__TAURI__)result=await window.__TAURI__.core.invoke('team',{query});
    else{
      const r=await gitLabFetch('/api/team?'+query,{signal:controller.signal});
      result=await r.json();
      if(!r.ok)throw Error(result.error);
    }
    if(id!==request)return;
    data=result;period=next;
    if(data.skipped?.length){
      $('error').textContent='Неполный отчёт. Исключены проекты: '+data.skipped.join(' / ');
      $('error').hidden=false;
    }
    const scope=$('scope');
    const group=$('groupSelect');
    projectGroups.configure(data.projects,group);
    projectGroups.populate(data.projects,group.value,scope,scope.value,true);
    $('connection').textContent=data.demo?'Демо · Подключить GitLab':'GitLab';
    $('status').textContent=period.start+' — '+period.to+' · Участников: '+data.members.length+' · Обновлено в '+new Date().toLocaleTimeString('ru-RU');
    render();
  }catch(e){
    if(id!==request)return;
    $('status').textContent='Отчёт недоступен';
    $('error').textContent=e.message||String(e);
    $('error').hidden=false;
  }finally{if(id===request){$('refresh').disabled=false;schedule()}}
}
function mode(monitor){
  monitoring=monitor;
  $('annual').setAttribute('aria-current',!monitor);
  $('monitor').setAttribute('aria-current',monitor);
  $('heading').textContent=monitor?'Активность команды':'Итоги команды';
  $('yearBox').hidden=monitor;
  for(const name of ['endBox','windowBox','autoBox'])$(name).hidden=!monitor;
  refresh();
}
function csv(value){
  const s=String(value);
  return '"'+(/^[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
}
let exporting=false;
$('export').onclick=async()=>{
  if(exporting)return;
  const status=$('exportStatus');
  status.hidden=false;
  status.classList.remove('failed');
  status.textContent='Подготовка CSV…';
  exporting=true;
  $('export').disabled=true;
  try{
  const group=$('groupSelect').value;
  const rows=[['GitPulse',data.demo?'Демо':'GitLab',period.start,period.to,
    group?projectGroups.display(group):'Все группы',$('scope').value?summary.projects[0].name:'Все проекты']];
  if(monitoring)rows.push(['Предыдущий период',period.from,period.previousEnd]);
  if(data.skipped?.length)rows.push(['Неполный отчёт',...data.skipped]);
  for(const table of tables)rows.push([],...table);
  rows.push([],[$('coverage').textContent]);
  const text=rows.map(row=>row.map(csv).join(';')).join('\r\n');
  const name='gitpulse-'+period.start+'-'+period.to+'.csv';
  if(window.__TAURI__){
    const path=await window.__TAURI__.core.invoke('save_csv',{name,text});
    status.textContent=path?'CSV сохранён · '+path:'Сохранение отменено';
  }else{
    const link=el('a');
    link.href=URL.createObjectURL(new Blob(['\ufeff',text],{type:'text/csv;charset=utf-8'}));
    link.download=name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    status.textContent='Файл передан браузеру · '+name;
  }
  }catch(error){
    status.classList.add('failed');
    status.textContent='Ошибка экспорта · '+(error.message||String(error));
  }finally{
    exporting=false;
    $('export').disabled=$('report').hidden;
  }
};
const year=Number(today().slice(0,4));
for(let y=year;y>=2005;y--)$('year').add(new Option(String(y),String(y)));
$('end').required=true;
$('end').max=$('end').value=today();
$('end').onchange=()=>{rolling=$('end').value===today();refresh()};
$('annual').onclick=()=>mode(false);
$('monitor').onclick=()=>mode(true);
$('scope').onchange=()=>{if(!$('report').hidden)render()};
$('groupSelect').onchange=()=>{
  projectGroups.populate(data.projects,$('groupSelect').value,$('scope'),'',true);
  if(!$('report').hidden)render();
};
$('metric').onchange=drawChart;
$('year').onchange=$('windowSize').onchange=$('refresh').onclick=refresh;
$('auto').onchange=schedule;
mode(false);
