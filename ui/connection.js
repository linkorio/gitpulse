'use strict';

const gitLabFetch=(()=>{
  const key='gitpulse-connection';
  const desktop=window.__TAURI__?.core;
  const trigger=document.getElementById('connection');
  const dialog=document.createElement('dialog');
  dialog.className='gitlab-settings';
  dialog.setAttribute('aria-labelledby','connection-title');
  dialog.innerHTML=`
    <form autocomplete="off">
      <div class="bar"><h2 id="connection-title">Подключение GitLab</h2>
        <button type="button" class="cancel" aria-label="Закрыть">×</button></div>
      <label>Адрес GitLab
        <input type="url" required autofocus placeholder="https://gitlab.example.com" maxlength="2048" spellcheck="false">
      </label>
      <label>Токен API с правом read_api
        <input type="password" required autocomplete="off" maxlength="1024" spellcheck="false">
      </label>
      <small>${desktop?'Настройки действуют до закрытия приложения.':'Настройки хранятся в сеансе этой вкладки.'} Адрес и токен не записываются в базу данных.</small>
      <div role="alert"></div>
      <div class="tools">
        <button type="button" class="disconnect">Отключить</button>
        <button type="submit" class="primary">Подключить</button>
      </div>
    </form>`;
  document.body.append(dialog);
  const form=dialog.querySelector('form');
  const [address,secret]=form.querySelectorAll('input');
  const message=form.querySelector('[role=alert]');
  const disconnect=form.querySelector('.disconnect');
  const submit=form.querySelector('[type=submit]');
  function stored(){
    try{return JSON.parse(sessionStorage.getItem(key))}
    catch{return null}
  }
  const headers=({host,token})=>({'X-GitLab-Host':host,'X-GitLab-Token':token});

  async function render(){
    const host=desktop?await desktop.invoke('connection_host'):stored()?.host;
    address.value=host||'';
    disconnect.hidden=!host;
    if(host)trigger.textContent='GitLab · подключено';
  }
  render().catch(()=>{disconnect.hidden=true});
  trigger.onclick=()=>{
    message.textContent='';
    dialog.showModal();
  };
  form.querySelector('.cancel').onclick=()=>dialog.close();
  dialog.onclose=()=>{secret.value=''};
  dialog.oncancel=e=>{if(submit.disabled)e.preventDefault()};
  disconnect.onclick=async()=>{
    try{
      if(desktop)await desktop.invoke('disconnect');
      else sessionStorage.removeItem(key);
      location.reload();
    }catch{message.textContent='Не удалось отключить GitLab.'}
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    let url;
    try{url=new URL(address.value.trim())}
    catch{message.textContent='Проверьте адрес GitLab.';return}
    const token=secret.value.trim();
    if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash){
      message.textContent='Введите HTTPS-адрес GitLab без логина, пароля и параметров.';
      return;
    }
    if(!/^[!-~]+$/.test(token)){
      message.textContent='Проверьте токен GitLab.';
      return;
    }
    const candidate={host:url.href.replace(/\/+$/,''),token};
    message.textContent='Проверяем подключение…';
    for(const field of form.elements)field.disabled=true;
    try{
      if(desktop)await desktop.invoke('connect',candidate);
      else{
        const result=await fetch('/api/connect',{headers:headers(candidate),redirect:'error'});
        if(!result.ok)throw (await result.json()).error;
        sessionStorage.setItem(key,JSON.stringify(candidate));
      }
      secret.value='';
      location.reload();
    }catch(error){
      message.textContent=typeof error==='string'?error:'Не удалось подключиться. Проверьте соединение и настройки браузера.';
      for(const field of form.elements)field.disabled=false;
    }
  };
  return (path,options={})=>{
    const connection=stored();
    return fetch(path,{...options,redirect:'error',headers:connection?headers(connection):{}});
  };
})();
