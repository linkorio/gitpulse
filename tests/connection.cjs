// node tests/connection.cjs
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const script=new vm.Script(fs.readFileSync('ui/team.js','utf8')+'\n'+fs.readFileSync('ui/connection.js','utf8')+'\ngitLabFetch;');

async function check(desktop){
  let saved=null, last, fail=false, sessions=[],action,forgotten;
  function setSessions(list){
    sessions=list;
    saved=list[0]||null;
  }
  const store=new Map();
  const defaults='gitpulse-connection-defaults';
  const roster='gitpulse-roster:https://gitlab.invalid';
  const team={members:{alex:['demo@example.org']}};
  let exported;
  const localStorage={
    getItem:key=>store.get(key)??null,
    setItem:(key,value)=>store.set(key,value),
    removeItem:key=>store.delete(key)
  };
  const sessionStorage={
    getItem:key=>key==='gitpulse-connection'?JSON.stringify(sessions):null,
    setItem:(_,value)=>setSessions([JSON.parse(value)].flat()),
    removeItem:key=>{if(key==='gitpulse-connection')setSessions([])}
  };
  const core={async invoke(name,args){
    if(name==='connection_settings')return sessions;
    if(name==='forget_credentials'){forgotten=args.host;return}
    if(name==='switch_connection'){
      setSessions([sessions.find(s=>s.host===args.host),...sessions.filter(s=>s.host!==args.host)]);
      return;
    }
    if(name==='save_settings'){exported=args.text;return 'settings.json'}
    if(name==='disconnect'){if(fail)throw Error();assert.equal(args.host,saved.host);setSessions(sessions.slice(1));return}
    assert.equal(name,'connect');
    action=args.storage;
    if(action==='reuse')assert.equal(args.token,'');
    seenAuth=args.proxyAuth;
    last=args.proxy;
    if(fail)throw 'Ошибка подключения';
    setSessions([{host:args.host,proxy:args.proxy},...sessions.filter(s=>s.host!==args.host)]);
  }};
  async function fetch(path,{headers,method}){
    if(path==='/api/disconnect'){
      assert.equal(method,'POST');
      assert.equal(headers['X-GitLab-Token'],'test');
    }
    const auth=headers['X-GitLab-Proxy-Auth'];
    if(auth)assert.match(auth,/^[\x20-\x7e]+$/);
    seenAuth=auth?JSON.parse(auth):undefined;
    last=headers['X-GitLab-Proxy'];
    return {ok:!fail,json:async()=>({error:'Ошибка подключения'})};
  }
  async function load(){
    const picker={replaceChildren(){},add(){}},add={},address={focus(){}},secret={},fields={},disconnect={},forget={},message={};
    const backup={},file={},back={focus(){}},clear={},warning={},credentials={},panel={};
    const controls={
      remember:{checked:false},passphrase:{value:''},proxyUser:{value:''},proxyPassword:{value:''},
      useProxy:{checked:false},protocol:{value:'socks5h'},proxyHost:{value:'127.0.0.1',focus(){}},
      port:{valueAsNumber:1080},dns:{checked:true,parentElement:{}}
    };
    const form={
      reset(){},elements:Object.assign([address,secret,fields,...Object.values(controls)],controls),
      querySelectorAll:()=>[address,secret],
      querySelector:s=>({fieldset:fields,'#proxy-fields':panel,'.servers':picker,'.add-server':add,'.backup':backup,'.back':back,'.clear':clear,'.warning':warning,
        '.credentials':credentials,'[type=file]':file,'.disconnect':disconnect,'.forget':forget,'[role=alert]':message}[s]||{})
    };
    const dialog={setAttribute(){},querySelector:()=>form};
    const document={body:{append(){}},getElementById:()=>({dataset:{}}),createElement:name=>name==='a'?{click(){}}:dialog};
    class TestURL extends URL{
      static createObjectURL(blob){exported=blob.text();return 'blob:test'}
    }
    const request=script.runInNewContext({tr:text=>text,i18n:{locale:'ru-RU',template(){},error:text=>text},window:desktop?{__TAURI__:{core}}:{crypto:require('node:crypto').webcrypto},document,TextEncoder,TextDecoder,
      localStorage,sessionStorage,location:{reload(){}},fetch,URL:TestURL,Option:class{},Blob,setTimeout:()=>{}});
    await Promise.resolve();
    await Promise.resolve();
    const submit=(url='https://gitlab.invalid',token='test')=>{
      address.value=url;
      secret.value=token;
      return form.onsubmit({preventDefault(){}});
    };
    return {...controls,picker,add,backup,file,back,clear,warning,address,secret,forget,fields,panel,submit,disconnect,message,request};
  }
  let seenAuth;
  let ui=await load();
  assert.ok(ui.fields.disabled && ui.panel.inert);
  await ui.submit();
  assert.equal(last,undefined);
  ui=await load();
  ui.useProxy.checked=true;
  ui.useProxy.onchange();
  assert.ok(!ui.fields.disabled && !ui.panel.inert);
  ui.useProxy.checked=false;
  ui.useProxy.onchange();
  assert.ok(ui.fields.disabled && ui.panel.inert);
  ui.useProxy.checked=true;
  ui.useProxy.onchange();
  assert.ok(!ui.fields.disabled && !ui.panel.inert);
  ui.proxyUser.value='демо';
  await ui.submit();
  assert.match(ui.message.textContent,/оба поля/);
  ui.proxyPassword.value='п"%20@ ';
  await ui.submit();
  assert.deepEqual(Array.from(seenAuth),['демо','п"%20@ ']);
  assert.equal(ui.proxyPassword.value,'');
  const proxy='socks5h://127.0.0.1:1080';
  assert.equal(last,proxy);
  assert.deepEqual(JSON.parse(store.get(defaults)),{host:'https://gitlab.invalid',proxy});
  ui=await load();
  store.set(roster,JSON.stringify(team));
  store.set('gitpulse-roster:https://other.invalid','other');
  ui.disconnect.onclick();
  assert.ok(!ui.warning.hidden);
  ui.back.onclick();
  assert.ok(saved && ui.warning.hidden && store.has(roster));
  ui.disconnect.onclick();
  await ui.backup.onclick();
  const json=await exported;
  assert.deepEqual(JSON.parse(json),{version:2,host:'https://gitlab.invalid',proxy,teams:[{name:'Основная',roster:team}]});
  fail=true;
  await ui.clear.onclick();
  assert.ok(saved && store.has(roster));
  fail=false;
  await ui.clear.onclick();
  assert.equal(saved,null);
  assert.ok(!store.has(roster)&&!store.has(defaults));
  assert.equal(store.get('gitpulse-roster:https://other.invalid'),'other');
  ui=await load();
  const restore=async text=>{
    ui.file.files=[new Blob([text])];
    await ui.file.onchange();
  };
  await restore(json.replace('https://','http://'));
  assert.equal(ui.address.value,'');
  await restore(json);
  assert.ok(!store.has(roster)&&!saved);
  assert.equal(ui.address.value,'https://gitlab.invalid');
  assert.ok(!ui.secret.value && ui.disconnect.hidden && ui.forget.hidden);
  assert.ok(ui.useProxy.checked && ui.dns.checked);
  fail=true;
  await ui.submit();
  assert.ok(!store.has(roster));
  fail=false;
  await ui.submit();
  assert.deepEqual(JSON.parse(store.get(roster))[0].roster,team);
  const a=saved.host,b=a+'/second';
  store.set('gitpulse-project:'+a,'21');
  store.set('gitpulse-project:'+b,'42');
  ui=await load();
  ui.add.onclick();
  assert.equal(ui.address.value,'');
  assert.equal(ui.useProxy.checked,false);
  await ui.submit(b);
  assert.deepEqual(sessions.map(s=>s.host),[b,a]);
  assert.ok(!store.get(defaults).includes('test'));
  const secondTeams=[{name:'A',roster:team},{name:'B',roster:{members:{sam:['s@example.org']}}}];
  store.set('gitpulse-roster:'+b,JSON.stringify(secondTeams));
  ui=await load();
  await ui.backup.onclick();
  const secondFile=await exported;
  assert.deepEqual(JSON.parse(secondFile),{version:2,host:b,proxy:null,teams:secondTeams});
  ui.picker.value=a;
  await ui.picker.onchange();
  assert.equal(saved.host,a);
  assert.equal(saved.proxy,proxy);
  ui=await load();
  ui.picker.value=b;
  await ui.picker.onchange();
  ui=await load();
  ui.disconnect.onclick();
  await ui.clear.onclick();
  assert.equal(saved.host,a);
  assert.equal(saved.proxy,proxy);
  assert.ok(!store.has('gitpulse-roster:'+b));
  assert.ok(!store.has('gitpulse-project:'+b));
  assert.equal(store.get('gitpulse-project:'+a),'21');
  assert.deepEqual(JSON.parse(store.get(roster))[0].roster,team);
  ui=await load();
  ui.add.onclick();
  await restore(secondFile);
  assert.equal(ui.address.value,b);
  await ui.submit(b);
  assert.deepEqual(JSON.parse(store.get('gitpulse-roster:'+b)),secondTeams);
  ui=await load();
  ui.disconnect.onclick();
  await ui.clear.onclick();
  assert.equal(saved.host,a);
  ui=await load();
  assert.ok(ui.useProxy.checked && ui.dns.checked);
  if(!desktop){
    last=null;
    await ui.request('/api/projects');
    assert.equal(last,proxy);
  }
  ui.dns.checked=false;
  fail=true;
  await ui.submit();
  assert.equal(last,'socks5://127.0.0.1:1080');
  assert.equal(saved.proxy,proxy);
  assert.equal(JSON.parse(store.get(defaults)).proxy,proxy);
  assert.equal(ui.message.textContent,'Ошибка подключения');
  fail=false;
  ui.protocol.value='http';
  ui.protocol.onchange();
  assert.ok(ui.dns.parentElement.hidden);
  ui.proxyHost.value='user@example.invalid';
  await ui.submit();
  assert.equal(saved.proxy,proxy);
  ui.proxyHost.value='localhost';
  await ui.submit();
  assert.equal(last,'http://localhost:1080');
  ui=await load();
  ui.useProxy.checked=false;
  ui.useProxy.onchange();
  await ui.submit();
  assert.equal(last,undefined);
  ui=await load();
  ui.disconnect.onclick();
  await ui.clear.onclick();
  assert.equal(saved,null);
  assert.ok(!store.has(defaults));
  store.set(defaults,JSON.stringify({host:'https://gitlab.invalid'}));
  ui=await load();
  await ui.forget.onclick();
  assert.ok(!store.has(defaults));
  assert.equal(ui.address.value,'');
  store.set(defaults,'broken');
  ui=await load();
  assert.equal(ui.address.value,'');
  ui.remember.checked=true;
  ui.remember.onchange();
  const pass='demo-passphrase';
  if(!desktop)ui.passphrase.value=pass;
  ui.useProxy.checked=true;
  ui.proxyUser.value='demo-user';
  ui.proxyPassword.value='demo-password';
  await ui.submit(a);
  assert.equal(action,desktop?'save':undefined);
  assert.doesNotMatch(store.get(defaults),/test|demo-user|demo-password|demo-passphrase/);
  assert.equal(ui.passphrase.value,'');
  setSessions([]);
  ui=await load();
  assert.equal(ui.remember.checked,true);
  assert.ok(!ui.secret.value&&!ui.proxyPassword.value&&!ui.proxyUser.value);
  if(desktop){
    assert.equal(ui.secret.required,false);
    await ui.submit(a,'');
    assert.equal(action,'reuse');
    assert.equal(seenAuth,undefined);
    ui=await load();
    ui.remember.checked=false;
    ui.remember.onchange();
    fail=true;
    await ui.submit(a);
    assert.equal(action,'forget');
    assert.ok(JSON.parse(store.get(defaults)).remembered);
    fail=false;
    await ui.submit(a);
    assert.ok(!JSON.parse(store.get(defaults)).remembered);
    ui=await load();
    ui.remember.checked=true;
    await ui.submit(a);
    ui=await load();
    await ui.forget.onclick();
    assert.equal(forgotten,a);
    assert.ok(!store.has(defaults));
  }else{
    const original=store.get(defaults);
    assert.ok(JSON.parse(original).encrypted.data.length>0);
    ui.passphrase.value='wrong-passphrase';
    await ui.submit(a,'');
    assert.match(ui.message.textContent,/пароль GitPulse/);
    assert.equal(saved,null);
    ui.passphrase.value=pass;
    ui.proxyHost.value='other.invalid';
    await ui.submit(a,'');
    assert.equal(saved,null);
    assert.equal(store.get(defaults),original);
    ui.proxyHost.value='127.0.0.1';
    await ui.submit(a,'');
    assert.equal(saved.token,'test');
    assert.deepEqual(seenAuth,['demo-user','demo-password']);
    assert.equal(store.get(defaults),original);
    ui=await load();
    ui.disconnect.onclick();
    await ui.clear.onclick();
    assert.ok(!store.has(defaults));
  }
}
Promise.all([check(false),check(true)]).then(()=>console.log('OK: web, Tauri'));
