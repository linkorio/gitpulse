'use strict';
const glassUI=(()=>{
  const key='gitpulse-theme';
  const root=document.documentElement;
  try {root.dataset.theme=localStorage.getItem(key)==='light'?'light':'dark'}
  catch {root.dataset.theme='dark'}
  root.lang=i18n.language;
  const paths={
    users:'M3 20v-1a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v1 M6 7a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0 M16 4a3.5 3.5 0 0 1 0 6.5 M18 14a5 5 0 0 1 3 5v1',
    user:'M5 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1 M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
    folder:'M2 7V6a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7Z M2 10h20',
    refresh:'M20 5v6h-6 M4 19v-6h6 M20 11a8 8 0 0 0-14-4 M4 13a8 8 0 0 0 14 4',
    download:'M12 3v12m-5-5 5 5 5-5 M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4',
    settings:'M3 7h5m5 0h8M3 17h10m5 0h3 M8 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0 M13 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
    commit:'M2 12h5m10 0h5 M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0',
    opened:'M6 8v8 M13 5h1a4 4 0 0 1 4 4v7 M15 2l-3 3 3 3 M3 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0 M3 19a3 3 0 1 0 6 0 3 3 0 1 0-6 0 M15 19a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
    merged:'M6 8v8 M6 8q1 7 9 8 M3 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0 M3 19a3 3 0 1 0 6 0 3 3 0 1 0-6 0 M15 16a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
    closed:'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0 M9 9l6 6m0-6-6 6'
  };
  function svg(tag,attrs){
    const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
    return node;
  }
  function icon(name){
    const node=svg('svg',{class:'icon',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true});
    node.append(svg('path',{d:paths[name]}));
    return node;
  }
  function gradient(id,colors){
    const g=svg('linearGradient',{id,x1:0,x2:0,y1:0,y2:1});
    colors.forEach(([color,opacity],i)=>g.append(svg('stop',{offset:i/(colors.length-1),'stop-color':color,'stop-opacity':opacity})));
    return g;
  }
  function decorate(card,i,values){
    card.classList.add('stat','tone'+i);
    card.querySelector('.metric').prepend(icon(['commit','opened','merged','closed'][i]));
    if(values.length<2||!values.some(Boolean))return;
    const max=Math.max(...values);
    const points=values.map((v,k)=>[3+100*k/(values.length-1),35-30*v/max]);
    const d='M'+points.map(([x,y])=>x.toFixed(2)+' '+y.toFixed(2)).join(' L');
    const plot=svg('svg',{class:'spark',viewBox:'0 0 106 40','aria-hidden':true});
    const id='spark-'+i;
    plot.append(gradient(id,[['currentColor',.35],['currentColor',0]]),
      svg('path',{d:d+' V40 H3Z',fill:'url(#'+id+')'}),
      svg('path',{d,fill:'none',stroke:'currentColor','stroke-width':2,'stroke-linejoin':'round','stroke-linecap':'round'}),
      svg('circle',{cx:103,cy:points.at(-1)[1],r:2.6,fill:'currentColor'}));
    card.querySelector('.number').append(plot);
  }
  function icons(container){
    for(const element of container.querySelectorAll('[data-icon]'))element.prepend(icon(element.dataset.icon));
  }
  document.addEventListener('DOMContentLoaded',()=>{
    icons(document);
    const button=document.getElementById('theme');
    button.replaceChildren(icon('settings'));
    button.title=tr('Настройки');
    button.setAttribute('aria-label',button.title);
    button.setAttribute('aria-haspopup','dialog');
    const dialog=document.createElement('dialog');
    dialog.className='preferences';
    dialog.setAttribute('aria-labelledby','preferencesTitle');
    dialog.innerHTML=`
      <form method="dialog">
        <div class="bar"><h2 id="preferencesTitle">Настройки</h2><button aria-label="Закрыть" value="cancel">×</button></div>
        <label>Язык / Language<select name="language"><option value="ru" lang="ru">Русский</option><option value="en" lang="en">English</option></select></label>
        <label>Тема<select name="theme"><option value="dark">Тёмная</option><option value="light">Светлая</option></select></label>
        <small hidden>При смене языка страница перезагрузится.</small>
        <small role="alert" hidden>Не удалось сохранить настройки. Проверьте доступ к локальному хранилищу.</small>
        <div class="tools"><button type="button" class="connect">Подключение GitLab</button>
        <button type="button" class="members">Состав команды</button></div>
        <button class="primary" value="apply">Применить</button>
      </form>`;
    i18n.template(dialog);
    document.body.append(dialog);
    const form=dialog.querySelector('form');
    const {language,theme}=form.elements;
    const hint=form.querySelector('small'),error=form.querySelector('[role=alert]');
    const members=form.querySelector('.members');
    language.onchange=()=>{hint.hidden=language.value===i18n.language};
    button.onclick=()=>{
      language.value=i18n.language;
      theme.value=root.dataset.theme;
      hint.hidden=error.hidden=true;
      const edit=document.getElementById('editTeam');
      members.hidden=!edit||edit.hidden||edit.disabled;
      dialog.showModal();
    };
    for(const [target,id] of [[members,'editTeam'],[form.querySelector('.connect'),'connection']]){
      target.onclick=()=>{dialog.close();document.getElementById(id)?.click()};
    }
    form.onsubmit=event=>{
      if(event.submitter?.value==='cancel')return;
      root.dataset.theme=theme.value;
      const reload=language.value!==i18n.language;
      try{
        localStorage.setItem(key,theme.value);
        if(reload)localStorage.setItem('gitpulse-language',language.value);
      }catch{
        event.preventDefault();
        error.hidden=false;
        return;
      }
      if(reload)location.reload();
    };
  });
  return {decorate,gradient,icons};
})();
