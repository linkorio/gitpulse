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
        <button type="button" class="cancel" aria-label="Закрыть">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="M4 4L16 16M16 4L4 16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
          </svg>
        </button></div>
      <div class="credentials">
      <label class="server-list">Серверы GitLab
        <select class="servers"></select>
      </label>
      <button type="button" class="add-server" hidden>+ Подключить ещё один GitLab</button>
      <label>Адрес GitLab
        <input type="url" required autofocus autocomplete="off" placeholder="https://gitlab.example.com" maxlength="2048" spellcheck="false">
      </label>
      <label>Токен API с правом read_api
        <input type="password" required autocomplete="new-password" maxlength="1024" spellcheck="false">
      </label>
      <div class="proxy">
        <label class="setting">Использовать прокси<input type="checkbox" name="useProxy" aria-controls="proxy-fields"></label>
        <div id="proxy-fields" inert>
          <div class="proxy-content">
            <fieldset disabled>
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
              <div class="proxy-auth">
                <label>Логин прокси<input name="proxyUser" type="text" autocomplete="off" spellcheck="false" placeholder="Необязательно"></label>
                <label>Пароль прокси<input name="proxyPassword" type="password" autocomplete="new-password" placeholder="Необязательно"></label>
              </div>
              <label class="setting">Разрешать DNS через прокси<input type="checkbox" name="dns" checked></label>
            </fieldset>
          </div>
        </div>
      </div>
      <label class="setting remember" hidden>Запомнить токен и данные входа на прокси<input type="checkbox" name="remember"></label>
      <label class="unlock" hidden>Пароль для сохранённых данных GitPulse
        <input type="password" name="passphrase" autocomplete="new-password" minlength="12" disabled>
      </label>
      <small class="storage-hint">Адреса сохраняются на устройстве. Токен GitLab, логин и пароль прокси используются только в этом сеансе.</small>
      <button type="button" class="forget" hidden>Забыть адрес и прокси</button>
      <input type="file" accept=".json,application/json" hidden>
      <button type="button" class="restore">Импорт настроек</button>
      <small class="preview" hidden></small>
      <div class="tools">
        <button type="button" class="disconnect">Отключить</button>
        <button type="submit" class="primary">Подключить</button>
      </div>
      </div>
      <button type="button" class="backup" hidden>Экспорт настроек</button>
      <section class="warning" hidden>
        <strong>Отключиться от GitLab?</strong>
        <bdi></bdi>
        <p>Будут удалены подключение, адрес, прокси, все команды из формы и кэш отчётов этого подключения. Остальные серверы, файл team.json и выгрузки сохранятся.</p>
        <small>Можно сохранить адрес, прокси и все команды в JSON без токена и данных для входа на прокси. В файле могут быть личные данные.</small>
        <div class="tools">
          <button type="button" class="back">Отмена</button>
          <button type="button" class="clear">Отключить и очистить</button>
        </div>
      </section>
      <div role="alert"></div>
    </form>`;
  i18n.template(dialog);
  document.body.append(dialog);
  const form=dialog.querySelector('form');
  const [address,secret]=form.querySelectorAll('input');
  const {useProxy,protocol,proxyHost,port,dns,proxyUser,proxyPassword}=form.elements;
  const {remember,passphrase}=form.elements;
  const unlock=form.querySelector('.unlock');
  const hint=form.querySelector('.storage-hint');
  const canRemember=!!desktop||!!window.crypto?.subtle;
  form.querySelector('.remember').hidden=!canRemember;
  function savedEntry(host){
    return readList(localStorage,defaultsKey).find(s=>s.host===host);
  }
  function isRemembered(host){
    const saved=savedEntry(host);
    return canRemember && (desktop?saved?.remembered===true:saved?.encrypted?.version===1);
  }
  function canReuse(){
    return remember.checked&&!imported&&address.value===selected?.host&&isRemembered(selected.host);
  }
  function updateHint(){
    if(!canRemember)return;
    const reuse=canReuse();
    secret.required=!reuse;
    unlock.hidden=passphrase.disabled=!!desktop||!remember.checked;
    passphrase.required=!unlock.hidden;
    passphrase.autocomplete=reuse?'current-password':'new-password';
    if(unlock.hidden)passphrase.value='';
    if(!unlock.hidden){
      hint.textContent=reuse
        ?tr('Введите пароль GitPulse и оставьте токен и данные прокси пустыми. Для замены введите все данные заново.')
        :tr('Придумайте отдельный пароль от 12 символов для шифрования в этом браузере. Восстановить его нельзя.');
      return;
    }
    if(!remember.checked&&!isRemembered(address.value)){
      hint.textContent=tr('Адреса сохраняются на устройстве. Токен GitLab, логин и пароль прокси используются только в этом сеансе.');
      return;
    }
    hint.textContent=tr(reuse
      ?'Оставьте поля входа пустыми для подключения с сохранёнными данными. Для замены введите все данные заново.'
      :remember.checked?'После проверки данные будут сохранены в системном хранилище паролей.'
      :'Токен и данные входа на прокси действуют только в этом сеансе. После подключения сохранённые данные входа будут удалены.');
  }
  remember.onchange=updateHint;
  address.oninput=()=>{
    clearProxyAuth();
    if(selected){secret.value='';remember.checked=false}
    updateHint();
  };
  function clearProxyAuth(){proxyUser.value=proxyPassword.value=''}
  proxyHost.oninput=port.oninput=clearProxyAuth;
  const fields=form.querySelector('fieldset');
  const panel=form.querySelector('#proxy-fields');
  function showProxy(){
    panel.inert=fields.disabled=!useProxy.checked;
    dns.parentElement.hidden=protocol.value!=='socks5h';
  }
  useProxy.onchange=protocol.onchange=()=>{clearProxyAuth();showProxy()};
  const message=form.querySelector('[role=alert]');
  const disconnect=form.querySelector('.disconnect');
  const submit=form.querySelector('[type=submit]');
  const credentials=form.querySelector('.credentials');
  const warning=form.querySelector('.warning');
  const backup=form.querySelector('.backup');
  const preview=form.querySelector('.preview');
  const file=form.querySelector('[type=file]');
  const back=form.querySelector('.back');
  const clear=form.querySelector('.clear');
  let active, imported, closing=false;
  const headers=({host,token,proxy,proxyAuth})=>({'X-GitLab-Host':host,'X-GitLab-Token':token,
    ...(proxy?{'X-GitLab-Proxy':proxy}:{}),
    ...(proxy&&proxyAuth?{'X-GitLab-Proxy-Auth':JSON.stringify(proxyAuth)
      .replace(/[^\x20-\x7e]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'))}:{})});

  const forget=form.querySelector('.forget');
  function validSettings(data){
    if(!data || typeof data.host!=='string' || data.host.length>2048)return false;
    const url=new URL(data.host);
    if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)return false;
    if(data.proxy!=null){
      if(typeof data.proxy!=='string'||!data.proxy)return false;
      const proxy=new URL(data.proxy);
      if(!['http:','https:','socks5:','socks5h:'].includes(proxy.protocol)||
        proxy.username||proxy.password||proxy.search||proxy.hash||!proxy.hostname||
        (proxy.pathname && proxy.pathname!=='/')||proxy.port==='0'||
        (proxy.protocol.startsWith('socks')&&!proxy.port))return false;
    }
    return true;
  }
  // Первый элемент — активный. Поддерживаем и старую запись одного сервера.
  function readList(storage,k){
    try{
      const data=JSON.parse(storage.getItem(k));
      return (Array.isArray(data)?data:[data]).filter(item=>{
        try{return validSettings(item)}catch{return false}
      });
    }catch{return []}
  }
  function writeList(storage,k,entries){
    if(!entries.length)storage.removeItem(k);
    else storage.setItem(k,JSON.stringify(entries.length===1?entries[0]:entries));
  }
  // Пароль и ключ существуют только на время операции. Адрес и прокси
  // входят в проверяемые данные, чтобы подмена настроек не перенаправила токен.
  async function webCredentials(candidate,encrypted){
    const {host,proxy,token,proxyAuth}=candidate;
    const enc=new TextEncoder();
    const {subtle}=window.crypto;
    const salt=encrypted?Uint8Array.from(encrypted.salt):window.crypto.getRandomValues(new Uint8Array(16));
    const iv=encrypted?Uint8Array.from(encrypted.iv):window.crypto.getRandomValues(new Uint8Array(12));
    const base=await subtle.importKey('raw',enc.encode(passphrase.value),'PBKDF2',false,['deriveKey']);
    const key=await subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},
      base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
    const params={name:'AES-GCM',iv,additionalData:enc.encode(JSON.stringify([1,host,proxy]))};
    if(encrypted){
      const bytes=await subtle.decrypt(params,key,Uint8Array.from(encrypted.data));
      const saved=JSON.parse(new TextDecoder().decode(bytes));
      candidate.token=saved.token;
      if(saved.proxyAuth)candidate.proxyAuth=saved.proxyAuth;
      return encrypted;
    }
    const bytes=await subtle.encrypt(params,key,enc.encode(JSON.stringify({token,proxyAuth})));
    return {version:1,salt:[...salt],iv:[...iv],data:[...new Uint8Array(bytes)]};
  }
  function rememberServer({host,proxy,storage},encrypted){
    const others=readList(localStorage,defaultsKey).filter(s=>s.host!==host);
    const remembered=storage==='save'||storage==='reuse';
    writeList(localStorage,defaultsKey,[{host,proxy,encrypted,remembered:remembered||undefined},
      ...others.map(({host,proxy,remembered,encrypted})=>({host,proxy,remembered,encrypted}))]);
  }
  function forgetServer(host){
    writeList(localStorage,defaultsKey,readList(localStorage,defaultsKey).filter(s=>s.host!==host));
  }
  const picker=form.querySelector('.servers');
  const add=form.querySelector('.add-server');
  const restore=form.querySelector('.restore');
  let sessions=[], selected;
  function showServer(server){
    selected=server;
    const current=!!active&&selected?.host===active.host;
    secret.value='';
    clearProxyAuth();
    imported=null;
    preview.hidden=true;
    message.textContent='';
    fill(server||{});
    passphrase.value='';
    remember.checked=isRemembered(server?.host);
    updateHint();
    picker.value=server?.host||'';
    address.readOnly=current;
    disconnect.hidden=backup.hidden=!current;
    restore.hidden=current;
    forget.hidden=!server||!readList(localStorage,defaultsKey).some(s=>s.host===server.host);
    add.hidden=!server;
  }
  async function render(){
    sessions=desktop?await desktop.invoke('connection_settings'):readList(sessionStorage,key);
    active=sessions[0];
    const saved=readList(localStorage,defaultsKey).filter(s=>!sessions.some(v=>v.host===s.host));
    picker.replaceChildren();
    for(const s of sessions)picker.add(new Option(tr('Подключён · ')+s.host,s.host));
    for(const s of saved)picker.add(new Option(tr('Сохранён · ')+s.host,s.host));
    picker.add(new Option(tr('Новый сервер'),''));
    form.querySelector('.server-list').hidden=!sessions.length&&!saved.length;
    showServer(active||saved[0]);
    if(active){
      trigger.dataset.server=active.host.slice(8);
      trigger.title=active.host;
      trigger.textContent='GitLab';
    }
  }
  function reload(){
    closing=true;
    if(location.search)history.replaceState(null,'',location.pathname);
    location.reload();
  }
  picker.onchange=async()=>{
    const host=picker.value;
    const target=sessions.find(s=>s.host===host);
    if(!target||target===active){
      showServer(target||readList(localStorage,defaultsKey).find(s=>s.host===host));
      return;
    }
    closing=picker.disabled=add.disabled=disconnect.disabled=true;
    try{
      if(desktop)await desktop.invoke('switch_connection',{host});
      else writeList(sessionStorage,key,[target,...sessions.filter(s=>s!==target)]);
      reload();
    }catch{
      closing=picker.disabled=add.disabled=disconnect.disabled=false;
      picker.value=active.host;
      message.textContent=tr('Не удалось переключить сервер.');
    }
  };
  add.onclick=()=>{
    showServer(null);
    address.focus();
  };
  function fill({host,proxy}){
    clearProxyAuth();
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
  }
  render().catch(()=>{disconnect.hidden=true});
  forget.onclick=async()=>{
    const host=selected.host;
    try{
      if(isRemembered(host))await desktop.invoke('forget_credentials',{host});
      forgetServer(host);
      imported=null;
      preview.hidden=true;
      form.reset();
      await render();
      message.textContent=tr('Сохранённые адрес и прокси удалены.');
    }catch{message.textContent=tr('Не удалось удалить настройки.')}
  };
  trigger.onclick=()=>{
    message.textContent='';
    dialog.showModal();
  };
  form.querySelector('.cancel').onclick=()=>{if(!closing&&!submit.disabled)dialog.close()};
  dialog.onclose=()=>{
    secret.value='';
    clearProxyAuth();
    back.onclick();
    showServer(active||readList(localStorage,defaultsKey)[0]);
  };
  dialog.oncancel=e=>{if(submit.disabled||closing)e.preventDefault()};
  backup.onclick=async()=>{
    if(!active)return;
    backup.disabled=clear.disabled=true;
    try{
      const {host,proxy}=active;
      const raw=localStorage.getItem('gitpulse-roster:'+host)||sessionStorage.getItem('gitpulse-roster');
      const teams=parseTeamList(JSON.parse(raw));
      const text=JSON.stringify({version:2,host,proxy:proxy||null,teams});
      if(desktop){
        if(!await desktop.invoke('save_settings',{text}))return;
      }else{
        const link=document.createElement('a');
        link.download='gitpulse-settings-'+Date.now()+'.json';
        link.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));
        link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      }
      message.textContent=tr('Экспорт без токена. Храните файл в надёжном месте.');
    }catch{message.textContent=tr('Не удалось сохранить настройки.')}
    finally{backup.disabled=clear.disabled=false}
  };
  form.querySelector('.restore').onclick=()=>file.click();
  file.onchange=async()=>{
    const upload=file.files[0];
    file.value='';
    if(!upload||(active&&selected===active)||submit.disabled)return;
    secret.value='';
    clearProxyAuth();
    imported=null;
    preview.hidden=true;
    fill(selected||{});
    remember.checked=false;
    updateHint();
    submit.disabled=picker.disabled=add.disabled=restore.disabled=true;
    try{
      if(upload.size>8*1024*1024)throw Error();
      const data=JSON.parse(await upload.text());
      if(![1,2].includes(data.version)||!validSettings(data)||'token' in data||'proxyAuth' in data)throw Error();
      const host=new URL(data.host).href.replace(/\/+$/,'');
      if(sessions.some(s=>s.host===host))throw Error();
      if(data.version===2&&!Array.isArray(data.teams))throw Error();
      const teams=parseTeamList(data.version===2?data.teams:data.roster);
      imported={host,teams};
      fill({host,proxy:data.proxy});
      preview.textContent=tr('Проверьте адрес и прокси перед вводом токена. После подключения команды из файла заменят команды этого сервера.');
      preview.hidden=false;
      message.textContent='';
    }catch{message.textContent=tr('Проверьте файл настроек GitPulse.')}
    finally{submit.disabled=picker.disabled=add.disabled=restore.disabled=false}
  };
  disconnect.onclick=()=>{
    if(!active||active!==selected)return;
    message.textContent='';
    credentials.hidden=true;
    warning.hidden=false;
    form.querySelector('bdi').textContent=active.host;
    back.focus();
  };
  back.onclick=()=>{
    if(closing)return;
    warning.hidden=true;
    credentials.hidden=false;
    message.textContent='';
  };
  clear.onclick=async()=>{
    if(!active||closing)return;
    closing=clear.disabled=back.disabled=backup.disabled=true;
    try{
      if(desktop)await desktop.invoke('disconnect',{host:active.host,remembered:isRemembered(active.host)});
      else{
        const response=await fetch('/api/disconnect',{method:'POST',headers:headers(active),redirect:'error'});
        if(!response.ok)throw Error();
        writeList(sessionStorage,key,sessions.slice(1));
      }
      sessionStorage.removeItem('gitpulse-roster');
      localStorage.removeItem('gitpulse-roster:'+active.host);
      forgetServer(active.host);
      localStorage.removeItem('gitpulse-project:'+active.host);
      localStorage.removeItem('gitpulse-project-false');
      reload();
    }catch{
      closing=clear.disabled=back.disabled=backup.disabled=false;
      message.textContent=tr('Не удалось завершить очистку. Закройте другие окна GitPulse и повторите попытку.');
    }
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    if(closing||credentials.hidden||submit.disabled)return;
    let url;
    try{url=new URL(address.value.trim())}
    catch{message.textContent=tr('Проверьте адрес GitLab.');return}
    const token=secret.value.trim();
    if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash){
      message.textContent=tr('Введите HTTPS-адрес GitLab без логина, пароля и параметров.');
      return;
    }
    if(!desktop&&remember.checked&&passphrase.value&&
       [token,proxyPassword.value].includes(passphrase.value)){
      message.textContent=tr('Пароль GitPulse должен отличаться от токена и пароля прокси.');
      return;
    }
    const reuse=!token&&canReuse();
    if(!reuse&&!/^[!-~]+$/.test(token)){
      message.textContent=tr('Проверьте токен GitLab.');
      return;
    }
    const candidate={host:url.href.replace(/\/+$/,''),token};
    if(sessions.some(s=>s.host===candidate.host&&s!==selected)){
      message.textContent=tr('Сервер уже подключён. Выберите его в списке.');
      return;
    }
    if(imported && candidate.host!==imported.host){
      message.textContent=tr('Адрес отличается от файла. Закройте форму, чтобы отменить импорт.');
      return;
    }
    if(useProxy.checked){
      const login=proxyUser.value.trim(),password=proxyPassword.value;
      if(login||password){
        if(!login||!password){
          message.textContent=tr('Введите логин и пароль прокси или оставьте оба поля пустыми.');
          return;
        }
        candidate.proxyAuth=[login,password];
      }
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
    if(reuse&&candidate.proxyAuth){
      message.textContent=tr('Для замены данных прокси введите токен GitLab.');
      return;
    }
    if(desktop){
      if(remember.checked)candidate.storage=reuse?'reuse':'save';
      else if(isRemembered(candidate.host))candidate.storage='forget';
    }else if(remember.checked&&passphrase.value.length<12){
      message.textContent=tr('Придумайте отдельный пароль от 12 символов для шифрования в этом браузере. Восстановить его нельзя.');
      return;
    }
    message.textContent=tr('Проверяем подключение…');
    for(const field of form.elements)field.disabled=true;
    try{
      let encrypted;
      if(desktop)await desktop.invoke('connect',candidate);
      else{
        if(remember.checked){
          try{
            encrypted=await webCredentials(candidate,reuse?savedEntry(candidate.host).encrypted:null);
          }catch{
            throw tr('Проверьте пароль GitPulse, адрес сервера и параметры прокси.');
          }
        }
        const result=await fetch('/api/connect',{headers:headers(candidate),redirect:'error'});
        if(!result.ok)throw (await result.json()).error;
        writeList(sessionStorage,key,[candidate,...sessions.filter(s=>s.host!==candidate.host)]);
      }
      try{
        rememberServer(candidate,encrypted);
        if(imported){
          const rosterKey='gitpulse-roster:'+candidate.host;
          saveTeams(rosterKey,imported.teams);
        }
      }catch{
        window.alert(tr('Подключение установлено, но не все настройки удалось сохранить. Проверьте данные входа и состав команды.'));
      }
      sessionStorage.removeItem('gitpulse-roster');
      secret.value='';
      passphrase.value='';
      clearProxyAuth();
      reload();
    }catch(error){
      message.textContent=typeof error==='string'?i18n.error(error):tr('Не удалось подключиться. Проверьте соединение и настройки браузера.');
      for(const field of form.elements)field.disabled=false;
      updateHint();
      showProxy();
    }
  };
  return (path,options={})=>{
    if(closing)return Promise.reject(new Error(tr('Отключение GitLab')));
    const connection=active;
    return fetch(path,{...options,redirect:'error',headers:{
      ...(options.body?{'Content-Type':'application/json'}:{}),
      ...(connection?headers(connection):{})
    }});
  };
})();
