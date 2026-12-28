'use strict';
function mountProfile($,view){
const labels=[tr('Коммиты'),tr('Создал MR'),tr('Слил MR'),tr('Закрыл без слияния')];
const iso=d=>d.toISOString().slice(0,10);
const today=iso(new Date());
const dayMs=86400000;
const dayLabel=new Intl.DateTimeFormat(i18n.locale,{dateStyle:'long',timeZone:'UTC'});
const monthLabel=new Intl.DateTimeFormat(i18n.locale,{month:'short',timeZone:'UTC'});
const monthYear=new Intl.DateTimeFormat(i18n.locale,{month:'long',year:'numeric',timeZone:'UTC'});
const sum=arr=>arr.reduce((a,b)=>a+b,0);
const empty=()=>[0,0,0,0];
let response, start, end, chosenDay, lineProgress;
function preset(){
  const period=$('period').value;
  if(period==='manual')return;
  const year=Number(today.slice(0,4));
  $('to').value=period==='previous'?(year-1)+'-12-31':today;
  $('from').value=period==='previous'?(year-1)+'-01-01':period==='current'?year+'-01-01':iso(new Date(Date.parse(today)-(Number(period)-1)*dayMs));
}
$('period').onchange=preset;
for(const field of ['from','to']){
  $(field).max=today;
  $(field).onchange=()=>{$('period').value='manual'};
}
$('login').oninput=()=>{$('email').value=''};
function cell(tag,text,css=''){
  const node=document.createElement(tag);
  node.className=css;
  node.textContent=text;
  return node;
}
function value(counts,i){
  return i===0 && !response.hasEmail?'—':counts[i];
}
function lineValues([added,deleted,missing],commits){
  if(lineProgress&&commits)return ['…','…'];
  if(!response.hasEmail||missing&&missing===commits)return ['—','—'];
  return [added,deleted].map(n=>n.toLocaleString(i18n.locale)+(missing?'*':''));
}
function lineText(lines,commits){
  const [added,deleted]=lineValues(lines,commits);
  return tr('Добавлено строк: ')+added+tr(' · Удалено строк: ')+deleted;
}
function detailsFor(date,counts){
  return dayLabel.format(date)+' · '+labels.map((label,i)=>label+': '+value(counts,i)).join(' · ');
}
function paint(){
  const filter=Number($('kind').value);
  const weeks=$('weeks');
  weeks.replaceChildren();
  const axis=cell('div','','week axis');
  for(const label of ['',tr('Пн'),'',tr('Ср'),'',tr('Пт'),'',tr('Вс')])axis.append(cell('span',label));
  weeks.append(axis);
  let column, total=0, active=0, selected,initial;
  const months=new Map(), totals=empty(),monthLines=new Map(),lines=[0,0,0];
  for(let t=start;t<=end;t+=dayMs){
    const d=new Date(t),key=iso(d),weekday=(d.getUTCDay()+6)%7;
    const counts=response.days[key]||empty();
    const month=key.slice(0,7);
    if(!months.has(month)){
      months.set(month,empty());
      monthLines.set(month,[0,0,0]);
    }
    const daily=response.lines?.[key]||[0,0,counts[0]];
    daily.forEach((v,i)=>{lines[i]+=v;monthLines.get(month)[i]+=v});
    counts.forEach((v,i)=>{totals[i]+=v;months.get(month)[i]+=v});
    if(t===start||weekday===0){
      column=cell('div','','week');
      column.append(cell('span',''));
      for(let blank=0;blank<weekday;blank++)column.append(cell('span',''));
      weeks.append(column);
    }
    if(d.getUTCDate()===1 || (t===start && end-start<32*dayMs)){
      column.firstChild.textContent=monthLabel.format(d).replace('.','');
    }
    const n=filter<0?sum(counts):counts[filter];
    total+=n;
    if(n)active++;
    const button=cell('button','','square l'+(n===0?0:n<3?1:n<6?2:n<10?3:4));
    button.title=detailsFor(d,counts)+' · '+lineText(daily,counts[0]);
    button.setAttribute('aria-label',button.title);
    button.setAttribute('aria-pressed','false');
    button.onclick=()=>{
      if(selected){
        selected.classList.remove('chosen');
        selected.setAttribute('aria-pressed','false');
      }
      chosenDay=key;
      selected=button;
      selected.classList.add('chosen');
      selected.setAttribute('aria-pressed','true');
      const detail=$('day');
      detail.replaceChildren(cell('strong',dayLabel.format(d)));
      counts.forEach((v,i)=>{
        const stat=cell('span',labels[i],'day-stat tone'+i);
        stat.append(cell('b',value(counts,i)));
        detail.append(stat);
      });
      detail.append(cell('span',lineText(daily,counts[0])));
    };
    column.append(button);
    if(key===chosenDay||(!chosenDay&&n)||!initial)initial=button;
  }
  initial?.onclick();
  $('summary').textContent=tr('Действий: ')+total+tr(' · Активных дней: ')+active+tr(' · Выберите день для подробностей');
  $('lineTotals').textContent=lineProgress||lineText(lines,totals[0])+
    (lines[2]?tr(' · * Частичные данные. Коммитов без статистики строк: ')+lines[2]:'');
  $('grid').replaceChildren();
  labels.forEach((label,i)=>{
    const card=cell('article','');
    card.append(cell('div',label,'metric'),cell('div',value(totals,i),'number '+['violet','blue','success','failed'][i]));
    glassUI.decorate(card,i,[...months.values()].map(bucket=>bucket[i]));
    $('grid').append(card);
  });
  $('rows').replaceChildren();
  for(const [month,counts] of [...months].reverse()){
    const tr=cell('tr','');
    tr.append(cell('td',monthYear.format(new Date(month+'-01'))));
    counts.forEach((_,i)=>tr.append(cell('td',value(counts,i))));
    for(const n of lineValues(monthLines.get(month),counts[0]))tr.append(cell('td',n));
    $('rows').append(tr);
  }
}
$('kind').onchange=paint;
const group=$('profileGroup'),project=$('profileProject');
let catalog,request=0,controller;
async function profileRequest(method,query,signal){
  if(window.__TAURI__)return window.__TAURI__.core.invoke(method,query?{query}:{});
  const r=await gitLabFetch('/api/'+method+(query?'?'+query:''),{signal});
  const result=await r.json();
  if(!r.ok)throw Error(result.error);
  return result;
}
group.onchange=()=>{
  projectGroups.populate(catalog,group.value,project,'',true);
  $('apply').disabled=false;
};
project.onchange=()=>{$('apply').disabled=false};
async function load(e){
  e?.preventDefault();
  if($('apply').disabled)return;
  const id=++request;
  controller?.abort();
  controller=new AbortController();
  const {signal}=controller;
  const from=$('from').value,to=$('to').value;
  const params=new URLSearchParams({from,to,lines:'lazy',user:$('login').value.trim(),email:$('email').value.trim()});
  $('results').hidden=true;
  $('error').hidden=true;
  $('status').textContent=tr('Собираем активность…');
  $('project').textContent='';
  $('apply').disabled=true;
  try{
    if(from>to || Date.parse(to)-Date.parse(from)>365*dayMs)throw Error(tr('Выберите период от 1 до 366 дней'));
    if(!catalog){
      const result=await view.catalog(()=>profileRequest('projects','',signal));
      if(id!==request)return;
      catalog=result.projects;
      projectGroups.configure(catalog,group,'');
      projectGroups.populate(catalog,'',project,'',true);
    }
    if(group.value)params.set('group',group.value);
    if(project.value)params.set('project',project.value);
    const result=await profileRequest('activity',params.toString(),signal);
    if(id!==request)return;
    response=result;
    chosenDay=null;
    lineProgress=result.lineJobs?.length?tr('Загружаем строки…'):'';
    start=Date.parse(from);end=Date.parse(to);
    $('connection').textContent=response.demo?tr('Демо · Подключить GitLab'):'GitLab';
    $('project').textContent=(!params.has('project')&&(!group.value||group.value==='/')?tr(response.project):response.project)+(params.has('project')?'':' · '+response.projectCount);
    $('status').textContent='@'+response.user+' · '+from+' — '+to+' · UTC';
    if(response.hasEmail&&!response.demo)$('status').textContent+=tr(' · Коммитов только из MR: ')+response.mrOnly;
    $('kind').value='-1';
    $('kind').options[1].disabled=!response.hasEmail;
    const warnings=[];
    if(response.skipped?.length)warnings.push(tr('Неполный отчёт. Исключены проекты: ')+response.skipped.map(i18n.error).join(' / '));
    if(response.incompleteMrs)warnings.push(tr('Не удалось полностью загрузить коммиты для ')+response.incompleteMrs+tr(' MR. Часть коммитов может отсутствовать.'));
    if(!response.hasEmail){
      warnings.push(tr('Email автора недоступен. Укажите его в фильтре для подсчёта коммитов. Календарь пока учитывает только MR.'));
      $('advanced').open=true;
    }
    $('error').textContent=warnings.join(' ');
    $('error').hidden=!warnings.length;
    paint();
    $('results').hidden=false;
    if(lineProgress){
      $('apply').disabled=false;
      await loadLines([result],{from,to},signal,(done,total)=>{
        lineProgress=tr('Загружаем строки ')+done+tr(' из ')+total;
        $('lineTotals').textContent=lineProgress;
      });
      if(id!==request)return;
      lineProgress='';
      paint();
    }
  }catch(err){
    if(id!==request)return;
    $('status').textContent=tr('Не удалось загрузить статистику');
    $('error').textContent=i18n.error(err.message||String(err));
    $('error').hidden=false;
  }finally{if(id===request)$('apply').disabled=false}
}
$('filters').onsubmit=load;
preset();
load();
}
