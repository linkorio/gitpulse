'use strict';
function mountCalendar(container){
  if(!container.querySelector('input[type=date]'))return;
  const dialog=document.createElement('dialog');
  dialog.className='date-dialog';
  dialog.setAttribute('aria-labelledby','dateHeading');
  dialog.innerHTML=`
    <div class="bar"><h2 id="dateHeading"></h2><button type="button" class="date-close" aria-label="Закрыть">×</button></div>
    <div class="date-nav">
      <button type="button" aria-label="Предыдущий месяц">‹</button>
      <select aria-label="Месяц"></select><select aria-label="Год"></select>
      <button type="button" aria-label="Следующий месяц">›</button>
    </div>
    <div class="weekdays" aria-hidden="true"><span>Пн</span><span>Вт</span><span>Ср</span><span>Чт</span><span>Пт</span><span>Сб</span><span>Вс</span></div>
    <div class="date-days"></div>
    <div class="bar date-footer"><small>UTC</small><button type="button">Сегодня</button></div>`;
  i18n.template(dialog);
  container.append(dialog);
  const [close,prev,next,now]=dialog.querySelectorAll('button');
  const [month,year]=dialog.querySelectorAll('select');
  const days=dialog.querySelector('.date-days');
  const dateKey=date=>date.toISOString().slice(0,10);
  const stamp=(y,m,d)=>Date.UTC(y,m,d);
  const fullDate=new Intl.DateTimeFormat(i18n.locale,{dateStyle:'full',timeZone:'UTC'});
  const monthNames=[tr('Январь'),tr('Февраль'),tr('Март'),tr('Апрель'),tr('Май'),tr('Июнь'),tr('Июль'),tr('Август'),tr('Сентябрь'),tr('Октябрь'),tr('Ноябрь'),tr('Декабрь')];
  monthNames.forEach((name,i)=>month.add(new Option(name,String(i))));
  const dayMs=86400000;
  let input,first,last,cursor;
  const clamp=t=>Math.max(first,Math.min(last,t));

  function choose(t){
    if(t<first||t>last)return;
    const value=dateKey(new Date(t));
    dialog.close();
    if(input.value===value)return;
    input.value=value;
    input.dispatchEvent(new Event('input',{bubbles:true}));
    input.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function moveMonth(y,m,focus=false){
    const d=Math.min(new Date(cursor).getUTCDate(),new Date(stamp(y,m+1,0)).getUTCDate());
    draw(stamp(y,m,d),focus);
  }
  function draw(t,focus){
    cursor=clamp(t);
    const date=new Date(cursor), y=date.getUTCFullYear(),m=date.getUTCMonth();
    const start=stamp(y,m,1),offset=(new Date(start).getUTCDay()+6)%7;
    const today=dateKey(new Date());
    year.value=String(y);
    month.value=String(m);
    for(const option of month.options){
      const index=Number(option.value);
      option.disabled=stamp(y,index+1,1)<=first||stamp(y,index,1)>last;
    }
    prev.disabled=start<=first;
    next.disabled=stamp(y,m+1,1)>last;
    days.replaceChildren();
    for(let i=0;i<42;i++){
      const time=start+(i-offset)*dayMs;
      const d=new Date(time);
      const key=dateKey(d);
      const button=document.createElement('button');
      button.type='button';
      button.className='date-cell';
      button.textContent=d.getUTCDate();
      button.disabled=time<first||time>last;
      button.tabIndex=time===cursor?0:-1;
      button.setAttribute('aria-label',fullDate.format(d));
      button.setAttribute('aria-pressed',String(key===input.value));
      if(key===today)button.setAttribute('aria-current','date');
      if(d.getUTCMonth()!==m)button.classList.add('adjacent');
      button.onclick=()=>choose(time);
      days.append(button);
      if(focus && time===cursor)button.focus({preventScroll:true});
    }
  }
  days.onkeydown=e=>{
    const distance={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];
    if(distance){
      e.preventDefault();
      draw(cursor+distance*dayMs,true);
    }else if(['PageUp','PageDown'].includes(e.key)){
      e.preventDefault();
      moveMonth(+year.value,+month.value+(e.key==='PageUp'?-1:1),true);
    }
  };
  prev.onclick=()=>moveMonth(+year.value,+month.value-1);
  next.onclick=()=>moveMonth(+year.value,+month.value+1);
  year.onchange=month.onchange=()=>moveMonth(+year.value,+month.value);
  close.onclick=()=>dialog.close();
  now.onclick=()=>choose(Date.parse(dateKey(new Date())));
  dialog.onclick=e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
  };

  function open(field,title){
    input=field;
    first=Date.parse(field.min);
    last=Date.parse(field.max);
    dialog.querySelector('h2').textContent=title;
    year.replaceChildren();
    for(let y=new Date(last).getUTCFullYear();y>=new Date(first).getUTCFullYear();y--){
      year.add(new Option(String(y),String(y)));
    }
    dialog.showModal();
    draw(field.value?Date.parse(field.value):last,true);
  }
  for(const field of container.querySelectorAll('input[type=date]')){
    const title=field.id==='from'?tr('Начало периода'):tr('Конец периода');
    const wrapper=document.createElement('span');
    wrapper.className='date-field';
    const trigger=document.createElement('button');
    trigger.type='button';
    trigger.className='date-trigger';
    trigger.setAttribute('aria-haspopup','dialog');
    trigger.setAttribute('aria-label',tr('Открыть календарь · ')+title);
    trigger.innerHTML='<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="4"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h2m4 0h2"/></svg>';
    field.before(wrapper);
    wrapper.append(field,trigger);
    trigger.onclick=e=>{e.preventDefault();open(field,title)};
    field.onkeydown=e=>{
      if(e.key==='F4'||(e.key==='ArrowDown'&&e.altKey)){
        e.preventDefault();
        open(field,title);
      }
    };
  }
}
