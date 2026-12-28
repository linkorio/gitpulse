// node tests/connection.cjs
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const script=new vm.Script(fs.readFileSync('ui/connection.js','utf8')+'\ngitLabFetch;');

async function check(desktop){
  let saved=null, last, fail=false;
  let defaults=null;
  const localStorage={
    getItem:()=>defaults,
    setItem:(key,value)=>{
      assert.equal(key,'gitpulse-connection-defaults');
      defaults=value;
    },
    removeItem:()=>{defaults=null}
  };
  const sessionStorage={
    getItem:()=>JSON.stringify(saved),
    setItem:(_,value)=>{saved=JSON.parse(value)},
    removeItem:key=>{if(key==='gitpulse-connection')saved=null}
  };
  const core={async invoke(name,args){
    if(name==='connection_settings')return saved;
    if(name==='disconnect'){saved=null;return}
    assert.equal(name,'connect');
    last=args.proxy;
    if(fail)throw 'Ошибка подключения';
    saved={host:args.host,proxy:args.proxy};
  }};
  async function fetch(path,{headers}){
    last=headers['X-GitLab-Proxy'];
    return {ok:!fail,json:async()=>({error:'Ошибка подключения'})};
  }
  async function load(){
    const address={},secret={},fields={},disconnect={},forget={},message={};
    const controls={
      useProxy:{checked:false},protocol:{value:'socks5h'},proxyHost:{value:'127.0.0.1',focus(){}},
      port:{valueAsNumber:1080},dns:{checked:true,parentElement:{}}
    };
    const form={
      reset(){},elements:Object.assign([address,secret,fields,...Object.values(controls)],controls),
      querySelectorAll:()=>[address,secret],
      querySelector:s=>({fieldset:fields,'.disconnect':disconnect,'.forget':forget,'[role=alert]':message}[s]||{})
    };
    const dialog={setAttribute(){},querySelector:()=>form};
    const document={body:{append(){}},getElementById:()=>({}),createElement:()=>dialog};
    const request=script.runInNewContext({tr:text=>text,i18n:{locale:'ru-RU',template(){},error:text=>text},window:desktop?{__TAURI__:{core}}:{},document,
      localStorage,sessionStorage,location:{reload(){}},fetch,URL});
    await Promise.resolve();
    await Promise.resolve();
    const submit=()=>{
      address.value='https://gitlab.invalid';
      secret.value='test';
      return form.onsubmit({preventDefault(){}});
    };
    return {...controls,address,secret,forget,fields,submit,disconnect,message,request};
  }
  let ui=await load();
  assert.ok(ui.fields.disabled && ui.fields.hidden);
  await ui.submit();
  assert.equal(last,undefined);
  ui=await load();
  ui.useProxy.checked=true;
  ui.useProxy.onchange();
  assert.ok(!ui.fields.disabled && !ui.fields.hidden);
  await ui.submit();
  const proxy='socks5h://127.0.0.1:1080';
  assert.equal(last,proxy);
  assert.deepEqual(JSON.parse(defaults),{host:'https://gitlab.invalid',proxy});
  await ui.disconnect.onclick();
  ui=await load();
  assert.equal(ui.address.value,'https://gitlab.invalid');
  assert.ok(!ui.secret.value && ui.disconnect.hidden && !ui.forget.hidden);
  assert.ok(ui.useProxy.checked && ui.dns.checked);
  await ui.submit();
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
  assert.equal(JSON.parse(defaults).proxy,proxy);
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
  await ui.disconnect.onclick();
  assert.equal(saved,null);
  assert.deepEqual(JSON.parse(defaults),{host:'https://gitlab.invalid'});
  ui=await load();
  await ui.forget.onclick();
  assert.equal(defaults,null);
  assert.equal(ui.address.value,'');
  defaults='broken';
  ui=await load();
  assert.equal(ui.address.value,'');
}
Promise.all([check(false),check(true)]).then(()=>console.log('OK: web, Tauri'));
