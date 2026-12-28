'use strict';

const gitLabFetch=(()=>{
  const key='gitpulse-connection';
  const defaultsKey='gitpulse-connection-defaults';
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
      <div class="proxy">
        <label class="setting"><input type="checkbox" name="useProxy" aria-controls="proxy-fields">Использовать прокси</label>
        <fieldset id="proxy-fields" hidden disabled>
          <label>Тип
            <select name="protocol">
              <option value="socks5h">SOCKS5</option>
              <option value="http">HTTP</option>
              <option value="https">HTTPS</option>
            </select>
          </label>
          <label>Адрес прокси
            <input name="proxyHost" type="text" value="127.0.0.1" required maxlength="255" spellcheck="false">
          </label>
          <label>Порт
            <input name="port" type="number" value="1080" min="1" max="65535" required>
          </label>
          <label class="setting"><input type="checkbox" name="dns" checked>Разрешать DNS через прокси</label>
        </fieldset>
      </div>
      <small>Адрес и прокси сохраняются на этом устройстве. Токен действует только в текущем сеансе.</small>
      <button type="button" class="forget" hidden>Забыть адрес и прокси</button>
      <div role="alert"></div>
      <div class="tools">
        <button type="button" class="disconnect">Отключить</button>
        <button type="submit" class="primary">Подключить</button>
      </div>
    </form>`;
  i18n.template(dialog);
  document.body.append(dialog);
  const form=dialog.querySelector('form');
  const [address,secret]=form.querySelectorAll('input');
  const {useProxy,protocol,proxyHost,port,dns}=form.elements;
  const fields=form.querySelector('fieldset');
  function showProxy(){
    fields.hidden=fields.disabled=!useProxy.checked;
    dns.parentElement.hidden=protocol.value!=='socks5h';
  }
  useProxy.onchange=protocol.onchange=showProxy;
  const message=form.querySelector('[role=alert]');
  const disconnect=form.querySelector('.disconnect');
  const submit=form.querySelector('[type=submit]');
  function stored(){
    try{return JSON.parse(sessionStorage.getItem(key))}
    catch{return null}
  }
  const headers=({host,token,proxy})=>({'X-GitLab-Host':host,'X-GitLab-Token':token,
    ...(proxy?{'X-GitLab-Proxy':proxy}:{})});

  const forget=form.querySelector('.forget');
  function defaults(){
    try{
      const data=JSON.parse(localStorage.getItem(defaultsKey));
      if(!data)return null;
      const url=new URL(data.host);
      if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)return null;
      if(data.proxy){
        const proxy=new URL(data.proxy);
        if(!['http:','https:','socks5:','socks5h:'].includes(proxy.protocol)||
          proxy.username||proxy.password||proxy.search||proxy.hash||!proxy.hostname)return null;
      }
      return data;
    }catch{return null}
  }
  async function render(){
    const active=desktop?await desktop.invoke('connection_settings'):stored();
    const saved=defaults();
    forget.hidden=!saved;
    const {host,proxy}=active||saved||{};
    useProxy.checked=!!proxy;
    if(proxy){
      const url=new URL(proxy);
      const type=url.protocol.slice(0,-1);
      protocol.value=type==='socks5'?'socks5h':type;
      dns.checked=type!=='socks5';
      proxyHost.value=url.hostname;
      port.value=url.port||(type==='https'?443:80);
    }
    showProxy();
    address.value=host||'';
    disconnect.hidden=!active;
    if(active)trigger.textContent=tr('GitLab · подключено');
  }
  render().catch(()=>{disconnect.hidden=true});
  forget.onclick=async()=>{
    try{
      localStorage.removeItem(defaultsKey);
      form.reset();
      await render();
      message.textContent=tr('Сохранённые адрес и прокси удалены.');
    }catch{message.textContent=tr('Не удалось удалить настройки.')}
  };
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
      sessionStorage.removeItem('gitpulse-roster');
      location.reload();
    }catch{message.textContent=tr('Не удалось отключить GitLab.')}
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    let url;
    try{url=new URL(address.value.trim())}
    catch{message.textContent=tr('Проверьте адрес GitLab.');return}
    const token=secret.value.trim();
    if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash){
      message.textContent=tr('Введите HTTPS-адрес GitLab без логина, пароля и параметров.');
      return;
    }
    if(!/^[!-~]+$/.test(token)){
      message.textContent=tr('Проверьте токен GitLab.');
      return;
    }
    const candidate={host:url.href.replace(/\/+$/,''),token};
    if(useProxy.checked){
      const host=proxyHost.value.trim();
      const type=protocol.value==='socks5h'&&!dns.checked?'socks5':protocol.value;
      try{
        if(!/^(?:[\w.-]+|\[[\da-f:]+\])$/i.test(host))throw new Error();
        const hostname=new URL('http://'+host).hostname;
        candidate.proxy=type+'://'+hostname+':'+port.valueAsNumber;
      }catch{
        message.textContent=tr('Укажите IP-адрес или имя прокси без протокола и порта.');
        proxyHost.focus();
        return;
      }
    }
    message.textContent=tr('Проверяем подключение…');
    for(const field of form.elements)field.disabled=true;
    try{
      if(desktop)await desktop.invoke('connect',candidate);
      else{
        const result=await fetch('/api/connect',{headers:headers(candidate),redirect:'error'});
        if(!result.ok)throw (await result.json()).error;
        sessionStorage.setItem(key,JSON.stringify(candidate));
      }
      try{
        localStorage.setItem(defaultsKey,JSON.stringify({host:candidate.host,proxy:candidate.proxy}));
      }catch{
        window.alert(tr('Подключение установлено, но не удалось сохранить адрес и прокси на устройстве.'));
      }
      sessionStorage.removeItem('gitpulse-roster');
      secret.value='';
      location.reload();
    }catch(error){
      message.textContent=typeof error==='string'?i18n.error(error):tr('Не удалось подключиться. Проверьте соединение и настройки браузера.');
      for(const field of form.elements)field.disabled=false;
      showProxy();
    }
  };
  return (path,options={})=>{
    const connection=stored();
    return fetch(path,{...options,redirect:'error',headers:{
      ...(options.body?{'Content-Type':'application/json'}:{}),
      ...(connection?headers(connection):{})
    }});
  };
})();
