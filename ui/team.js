'use strict';
function mountTeam($,view){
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
    const totals=zero(),previous=zero(),lines=[0,0,0],byProject=[],byMonth=new Map(),active=new Set();
    for(const project of projects){
      let commits=0;
      for(const [date,values] of Object.entries(project.days[login]||{})){
        if(date<period.from||date>period.to)continue;
        if(date<period.start){add(previous,values);continue}
        add(totals,values);
        add(lines,project.lines?.[login]?.[date]||[0,0,values[0]]);
        add(trend.get(bucket(date)),values);
        commits+=values[0];
        const m=months[Number(date.slice(5,7))-1];
        byMonth.set(m,(byMonth.get(m)||0)+values[0]);
        if(values.some(Boolean))active.add(date);
      }
      byProject.push([project.name,commits]);
    }
    add(overall,totals);add(before,previous);
    return {login,totals,previous,lines,byProject,active:active.size,peak:leaders([...byMonth]),main:leaders(byProject)};
  });
  return {projects,rows,overall,before,trend};
}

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
let loadingLines=false;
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
  const missingStats=!loadingLines&&rows.reduce((sum,r)=>sum+r.lines[2],0);
  const headers=['Участник','Коммиты',...(monitoring?['Ранее','Изменение']:[]),
    'Добавлено строк','Удалено строк',...(missingStats?['Коммитов без статистики строк']:[]),
    ...(monitoring?[]:['Основной проект','Пиковый месяц']),'Активных дней','Создал MR','Слил MR','Закрыл MR'];
  makeTable('people',headers,rows.map(r=>{
    const [added,deleted,missing]=r.lines;
    const unavailable=missing>0&&missing===r.totals[0];
    return [r.login,r.totals[0],...(monitoring?[r.previous[0],delta(r.totals[0],r.previous[0])]:[]),
      ...(loadingLines&&r.totals[0]?['…','…']:unavailable?['—','—']:[added,deleted]),...(missingStats?[missing]:[]),
      ...(monitoring?[]:[r.main,r.peak]),r.active,...r.totals.slice(1)];
  }));
  makeTable('projects',['Участник',...projects.map(p=>p.name),'Всего'],rows.map(r=>[r.login,...r.byProject.map(([,n])=>n),r.totals[0]]),true);
  tables.push([['Период',...titles],...[...summary.trend].map(([k,v])=>[k,...v])]);
  const missing=projects.reduce((n,p)=>n+p.unmatched,0);
  $('reviewAuthors').hidden=data.demo||!projects.some(p=>p.unmatchedAuthors?.length);
  $('coverage').textContent='Вне списка команды: '+missing+' коммитов за '+period.from+' — '+period.to+'. Они исключены из итогов.';
  const recovered=projects.reduce((n,p)=>n+(p.mrOnly||0),0);
  if(!data.demo)$('coverage').textContent+=' За этот же период учтено коммитов команды только из MR: '+recovered+'.';
  const incomplete=projects.reduce((n,p)=>n+(p.incompleteMrs||0),0);
  summary.incompleteMrs=incomplete;
  const warnings=[];
  if(missingStats)warnings.push('Строки подсчитаны частично. Коммитов без статистики строк: '+missingStats+'.');
  if(data.skipped?.length)warnings.push('Неполный отчёт. Исключены проекты: '+data.skipped.join(' / '));
  if(incomplete)warnings.push('Не удалось полностью загрузить коммиты для '+incomplete+' MR. Часть коммитов может отсутствовать.');
  $('error').textContent=warnings.join(' ');
  $('error').hidden=!warnings.length;
  $('report').hidden=false;
  $('export').disabled=exporting||loadingLines;
}
function schedule(){
  clearTimeout(scheduled);
  const minutes=Number($('auto').value);
  if(!loadingLines&&view.active&&monitoring&&minutes)scheduled=setTimeout(()=>{
    refresh();
  },minutes*60000);
}
let rosterKey;
async function teamHost(){
  if(window.__TAURI__)return window.__TAURI__.core.invoke('team_host');
  const response=await gitLabFetch('/api/team-host');
  if(!response.ok)throw Error('Не удалось определить адрес GitLab для команды.');
  return response.json();
}
const reports=new Map();
function rosterConfig(rows,fromFile=false){
  const members=Object.create(null),used=new Set();
  for(const [name,list] of rows){
    const login=name.trim().replace(/^@/,'').toLowerCase();
    if(!/^[a-z0-9._-]+$/.test(login))throw Error('Проверьте логин GitLab.');
    if(members[login])throw Error('Логин повторяется. Укажите все адреса в одной строке.');
    if(fromFile&&!list.trim())continue;
    const emails=list.split(',').map(s=>s.trim().toLowerCase());
    for(const email of emails){
      if(!email.includes('@'))throw Error('Укажите почту для каждого участника.');
      if(used.has(email))throw Error('Один адрес почты указан несколько раз.');
      used.add(email);
    }
    members[login]=emails;
  }
  if(fromFile)return {aliases:members};
  if(!Object.keys(members).length)throw Error('Добавьте хотя бы одного участника.');
  return {members};
}
function addMember(name='',emails=[]){
  const row=$('memberRow').content.firstElementChild.cloneNode(true);
  const [login,mail]=row.querySelectorAll('input');
  login.value=name;
  mail.value=emails.join(', ');
  if($('useFile').checked){
    login.readOnly=true;
    mail.required=false;
    mail.placeholder='Дополнительная почта';
    row.querySelector('button').hidden=true;
  }
  row.querySelector('button').onclick=()=>{
    row.remove();
    if(!$('rosterRows').childElementCount)addMember();
    showAuthors();
  };
  $('rosterRows').append(row);
  return login;
}
function currentRoster(){
  if(!rosterKey)return null;
  let raw;
  try{raw=localStorage.getItem(rosterKey)}catch{}
  // До появления постоянных настроек список жил только в открытой вкладке.
  if(!raw)try{raw=sessionStorage.getItem('gitpulse-roster')}catch{}
  if(!raw)return null;
  try{
    if(new Blob([raw]).size>1024*1024)return null;
    const {members,aliases}=JSON.parse(raw);
    return rosterConfig(Object.entries(aliases||members).map(([name,emails])=>[name,emails.join(',')]),!!aliases);
  }catch{return null}
}
function collectAuthors(projects){
  const authors=new Map();
  for(const project of projects){
    for(const {email,names,commits} of project.unmatchedAuthors||[]){
      if(!authors.has(email))authors.set(email,{email,names:new Set(),commits:0});
      const author=authors.get(email);
      author.commits+=commits;
      for(const name of names)author.names.add(name);
    }
  }
  return [...authors.values()].sort((a,b)=>b.commits-a.commits||a.email.localeCompare(b.email));
}
let authors=[],limit=30;
function showAuthors(){
  if(!authors.length)return;
  const rows=Array.from($('rosterRows').children,row=>row.querySelectorAll('input'));
  const used=new Set(rows.flatMap(([,mail])=>mail.value.split(',').map(s=>s.trim().toLowerCase())));
  const available=authors.filter(a=>!used.has(a.email));
  $('authorTitle').textContent='Авторы вне команды · адресов: '+available.length;
  const query=$('authorSearch').value.trim().toLowerCase();
  const matches=available.filter(a=>[a.email,...a.names].some(v=>v.toLowerCase().includes(query)));
  const list=$('authorList');
  list.replaceChildren();
  if(!matches.length)list.append(el('small',available.length?'Ничего не найдено':'Все адреса добавлены в форму.'));
  for(const {email,names,commits} of matches.slice(0,limit)){
    const row=el('div','','author-row');
    const info=el('div');
    info.append(el('strong',[...names].join(' · ')||'Без имени'),el('span',email),el('small','Коммитов: '+commits));
    const select=el('select');
    select.setAttribute('aria-label','Участник для '+email);
    select.add(new Option('Выбрать участника',''));
    rows.forEach(([login],i)=>{
      if(login.value.trim())select.add(new Option(login.value.trim(),String(i)));
    });
    select.onchange=()=>{
      if(!select.value)return;
      const [login,mail]=rows[Number(select.value)];
      mail.value=[mail.value.trim(),email].filter(Boolean).join(', ');
      $('authorFeedback').textContent='В форму добавлен адрес '+email+' для '+login.value+'.';
      showAuthors();
    };
    row.append(info,select);
    list.append(row);
  }
  $('moreAuthors').hidden=matches.length<=limit;
}
$('moreAuthors').onclick=()=>{limit+=30;showAuthors()};
$('authorSearch').onkeydown=e=>{if(e.key==='Enter')e.preventDefault()};
$('authorSearch').oninput=()=>{limit=30;showAuthors()};
$('rosterRows').oninput=showAuthors;
function openRoster(review=false){
  const roster=currentRoster();
  const loaded=!$('report').hidden&&!!summary;
  authors=loaded?collectAuthors(summary.projects):[];
  $('unknownAuthors').hidden=!authors.length;
  $('unknownAuthors').open=review;
  $('authorSearch').value=$('authorFeedback').textContent='';
  $('authorPeriod').textContent=loaded?'Выбранные проекты за '+period.from+' — '+period.to:'';
  limit=30;
  $('rosterError').hidden=true;
  $('resetRoster').hidden=!roster;
  const fileUsers=loaded&&!roster?.members?data.members:Object.keys(roster?.aliases||{});
  const useFile=loaded||(!!roster?.aliases&&$('setupTeam').hidden);
  $('fileChoice').hidden=!useFile||!fileUsers.length;
  $('useFile').checked=useFile&&!!fileUsers.length;
  $('useFile').onchange=()=>{
    $('rosterRows').replaceChildren();
    $('fileNote').hidden=!$('useFile').checked;
    $('addMember').hidden=$('useFile').checked;
    if($('useFile').checked){
      for(const login of fileUsers)addMember(login,roster?.aliases?.[login]);
    }else if(roster?.members){
      for(const [login,emails] of Object.entries(roster.members))addMember(login,emails);
    }else addMember();
    $('authorFeedback').textContent='';
    showAuthors();
  };
  $('useFile').onchange();
  $('rosterDialog').showModal();
  if(review)$('authorSearch').focus();
  else $('rosterRows').querySelector('input').focus();
}
$('editTeam').onclick=$('createRoster').onclick=()=>openRoster();
$('reviewAuthors').onclick=()=>openRoster(true);
$('cancelRoster').onclick=()=>$('rosterDialog').close();
$('addMember').onclick=()=>addMember().focus();
$('resetRoster').onclick=()=>{
  try{
    localStorage.removeItem(rosterKey);
    sessionStorage.removeItem('gitpulse-roster');
  }catch{
    $('rosterError').textContent='Не удалось удалить сохранённый состав.';
    $('rosterError').hidden=false;
    return;
  }
  reports.clear();
  $('rosterDialog').close();
  refresh();
};
$('rosterForm').onsubmit=e=>{
  e.preventDefault();
  try{
    const rows=Array.from($('rosterRows').children,row=>Array.from(row.querySelectorAll('input'),input=>input.value));
    const draft=rosterConfig(rows,$('useFile').checked);
    const config=JSON.stringify(draft);
    if(new Blob([config]).size>1024*1024)throw Error('Состав команды превышает 1 МиБ.');
    if(draft.aliases&&!Object.keys(draft.aliases).length)localStorage.removeItem(rosterKey);
    else localStorage.setItem(rosterKey,config);
    try{sessionStorage.removeItem('gitpulse-roster')}catch{}
    reports.clear();
    $('rosterDialog').close();
    refresh();
  }catch(e){
    $('rosterError').textContent=e.name==='Error'?e.message:'Не удалось сохранить состав на устройстве. Проверьте доступ к локальному хранилищу.';
    $('rosterError').hidden=false;
  }
};
let rolling=true;
async function refresh(reuse=false){
  clearTimeout(scheduled);
  loadingLines=false;
  const id=++request;
  controller?.abort();
  controller=new AbortController();
  $('error').hidden=true;
  $('setupTeam').hidden=true;
  $('report').hidden=true;
  $('export').disabled=true;
  $('status').textContent='Собираем данные проектов…';
  $('refresh').disabled=true;
  try{
    $('end').max=today();
    if(rolling)$('end').value=today();
    if(monitoring&&!$('end').checkValidity())throw Error('Проверьте конечную дату');
    const next=range($('year').value,monitoring?Number($('windowSize').value):0,$('end').value);
    const query=new URLSearchParams({from:next.from,to:next.to,lines:'lazy'}).toString();
    const host=await teamHost();
    if(id!==request)return;
    rosterKey=host?'gitpulse-roster:'+host:null;
    const roster=currentRoster();
    const rosterJSON=roster?JSON.stringify(roster):null;
    const saved=reports.get(monitoring);
    const cached=reuse===true&&saved?.query===query&&saved.host===host&&
      saved.rosterJSON===rosterJSON&&Date.now()-saved.time<60000;
    let result;
    if(cached)result=saved.result;
    else if(window.__TAURI__)result=await window.__TAURI__.core.invoke('team',{query,roster});
    else{
      const options={signal:controller.signal};
      if(roster)Object.assign(options,{method:'POST',body:rosterJSON});
      const r=await gitLabFetch('/api/team?'+query,options);
      result=await r.json();
      if(!r.ok)throw Error(result.error);
    }
    if(id!==request)return;
    $('editTeam').hidden=!!result.demo;
    if(result.needsTeam){
      reports.clear();
      $('status').textContent='Укажите состав команды для расчёта отчёта';
      $('setupTeam').hidden=false;
      return;
    }
    data=result;period=next;
    const time=cached?saved.time:Date.now();
    reports.set(monitoring,{query,time,result,host,rosterJSON});
    const scope=$('scope');
    const group=$('groupSelect');
    projectGroups.configure(data.projects,group);
    projectGroups.populate(data.projects,group.value,scope,scope.value,true);
    $('connection').textContent=data.demo?'Демо · Подключить GitLab':'GitLab';
    $('status').textContent=period.start+' — '+period.to+' · Участников: '+data.members.length+' · Обновлено в '+new Date(time).toLocaleTimeString('ru-RU');
    const pending=data.projects.filter(p=>p.lineJobs?.length);
    loadingLines=pending.length>0;
    render();
    if(loadingLines){
      const status=$('status').textContent;
      $('refresh').disabled=false;
      await loadLines(pending,period,controller.signal,(done,total)=>{
        $('status').textContent=status+' · Загружаем строки '+done+' из '+total;
      });
      if(id!==request)return;
      loadingLines=false;
      $('status').textContent=status;
      render();
    }
  }catch(e){
    if(id!==request)return;
    $('status').textContent='Отчёт недоступен';
    $('editTeam').hidden=!rosterKey;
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
  refresh(true);
}
function csv(value){
  const s=String(value);
  return '"'+(/^[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
}
let exporting=false;
$('export').onclick=async()=>{
  if(exporting||loadingLines)return;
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
  if(summary.incompleteMrs)rows.push(['MR с неполной историей коммитов',summary.incompleteMrs]);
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
    $('export').disabled=loadingLines||$('report').hidden;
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
view.leave=()=>clearTimeout(scheduled);
view.enter=()=>{if(!$('refresh').disabled)schedule()};
mode(false);
}
