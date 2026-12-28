const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const read=name=>fs.readFileSync('ui/'+name,'utf8');
const load=language=>vm.runInNewContext(read('i18n.js')+'\ni18n',{localStorage:{getItem:()=>language}});
const en=load('en'),ru=load('ru');
assert.equal(load(null).language,'ru');
assert.equal(ru.translate('Команда'),'Команда');
assert.equal(en.translate('Команда'),'Team');
assert.equal(en.translate('org/Проект'),'org/Проект');
assert.equal(en.error('org/api · GitLab HTTP 403. Проверьте токен и право read_api.'),'org/api · GitLab HTTP 403. Check the token and read_api scope.');
function check(value){
  const key=value.trim().replaceAll('&nbsp;','\u00a0');
  if(key!=='Русский'&&/[а-яё]/i.test(key)){
    assert.doesNotMatch(en.translate(key),/[а-яё]/i,key);
  }
}
function template(html){
  for(const match of html.matchAll(/>([^<>]+)<|(?:title|aria-label|placeholder)="([^"]+)"/g))check(match[1]||match[2]);
}
for(const name of fs.readdirSync('ui')){
  const source=read(name);
  if(name.endsWith('.html')){
    assert.ok(source.indexOf('/i18n.js')>=0&&source.indexOf('/i18n.js')<source.indexOf('/theme.js'));
    template(source);
  }
  if(name.endsWith('.js')){
    new vm.Script(source,{filename:name});
    for(const match of source.matchAll(/tr\('([^']+)'\)/g))assert.doesNotMatch(en.translate(match[1]),/[а-яё]/i);
    for(const match of source.matchAll(/innerHTML=\x60([^\x60]+)\x60/g))template(match[1]);
  }
}
const saved=new Map();
function preferences(){
  const noop=()=>{},button={replaceChildren:noop,setAttribute:noop};
  const language={},theme={},controls={'small':{},'[role=alert]':{},'.connect':{},'.members':{}};
  const form={elements:{language,theme},querySelector:key=>controls[key]};
  const dialog={querySelector:key=>key==='form'?form:null,querySelectorAll:()=>[],showModal:noop,setAttribute:noop};
  let mount,reloads=0;
  const root={dataset:{}};
  const document={documentElement:root,body:{append:noop},getElementById:id=>id==='theme'?button:null,
    createElement:()=>dialog,createElementNS:()=>({setAttribute:noop,append:noop}),querySelectorAll:()=>[],
    createTreeWalker:()=>({nextNode:()=>false}),addEventListener:(_,fn)=>mount=fn};
  vm.runInNewContext(read('i18n.js')+'\n'+read('theme.js'),{document,NodeFilter:{SHOW_TEXT:4},
    localStorage:{getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value)},location:{reload:()=>reloads++}});
  mount();
  button.onclick();
  return {button,root,theme,language,submit(value){form.onsubmit({submitter:{value}});return reloads}};
}
const first=preferences();
assert.equal(first.root.lang,'ru');
first.theme.value='light';
assert.equal(first.submit('apply'),0);
first.language.value='en';
assert.equal(first.submit('cancel'),0);
assert.equal(saved.has('gitpulse-language'),false);
assert.equal(first.submit('apply'),1);
const second=preferences();
assert.equal(second.root.lang,'en');
assert.equal(second.button.title,'Settings');
assert.equal(second.theme.value,'light');
second.language.value='ru';
assert.equal(second.submit('apply'),1);
assert.equal(preferences().button.title,'Настройки');
console.log('OK: ru, en');
