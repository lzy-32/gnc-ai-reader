'use strict';
const $=s=>document.querySelector(s);
function element(tag,text,cls) {
  const el=document.createElement(tag);
  if(text!=null) el.textContent=text;
  if(cls) el.className=cls;
  return el;
}
function button(title,fn,cls) {
  const b=element('button',title,cls);
  b.type='button';
  b.onclick=fn;
  return b;
}
function group(tag,cls,...nodes) {
  const node=element(tag,null,cls);
  node.append(...nodes);
  return node;
}
const main=$('main');
let archive=null, query='', order='published', tab=0, matches=[], searchText=new Map();
const filters=new Map();
const tags=(r,k)=>Object.hasOwn(r.tags,k)?r.tags[k]:[];
const terms=v=>v[2].split(/\s+/).filter(Boolean);
const tabs=[...document.querySelectorAll('nav button')];
tabs.forEach((b,i)=>b.onclick=()=>show(i));

function loadArchive(db) {
  archive=db;
  searchText.clear();
  for(const r of db?.records||[]) searchText.set(r.id,JSON.stringify(r).toLowerCase());
  $('#date').textContent=db?'最近更新　'+db.date:'';
  for(const [key,set] of filters){
    const def=db?.vocabulary.find(v=>v[0]===key);
    for(const t of set) if(!def||!terms(def).includes(t)) set.delete(t);
    if(!set.size) filters.delete(key);
  }
  if(!db) query='';
  show(db?tab:0);
}
function show(n) {
  tab=n;
  tabs.forEach((b,i)=>{
    b.classList.toggle('on',i===n);
    b.setAttribute('aria-pressed',i===n);
    b.disabled=!archive;
  });
  main.className=n||!archive?'wide':'';
  main.replaceChildren();
  if(!archive){
    main.append(group('section','empty',element('h2','在这台设备上打开研究档案'),
      element('p','从 GitHub 私有仓库同步，或选择电脑端生成的 GNC_AI.json。首次保存后即可离线检索、筛选和对比。'),
      group('div','row',button('连接 GitHub',openSync,'primary'),button('导入本地 JSON',chooseFile))));
    return;
  }
  filterRows();
  if(n===1) return compare();
  if(n===2){
    main.append(element('h2','受控词表'),element('p','第 '+archive.vocabularyVersion+' 版　·　'+archive.vocabulary.length+' 个分类维度　·　供收录与审校使用'),
      table(['分类维度','首选术语','适用范围'],archive.vocabulary.map(v=>[v[0],terms(v).join('、'),v[1]])));
    return;
  }
  const aside=element('aside',null,'closed');
  const fold=button('展开筛选 ＋',()=>{
    const closed=aside.classList.toggle('closed');
    fold.textContent=closed?'展开筛选 ＋':'收起筛选 −';
    fold.setAttribute('aria-expanded',!closed);
  });
  fold.id='fold';
  aside.append(group('div','row',element('strong','筛选条件'),fold,button('清除条件',resetFilters,'end reset')));
  archive.vocabulary.forEach((v,i)=>{
    const key=v[0], section=group('details','',element('summary',key));
    section.open=(i<5&&innerWidth>820)||filters.has(key);
    for(const term of terms(v)){
      const check=element('input');
      check.type='checkbox';
      check.checked=filters.get(key)?.has(term)||false;
      check.onchange=()=>{
        const set=filters.get(key)||new Set();
        if(check.checked) set.add(term); else set.delete(term);
        if(set.size) filters.set(key,set); else filters.delete(key);
        render();
      };
      const count=archive.records.filter(r=>tags(r,key).includes(term)).length;
      section.append(group('label','',element('small',count),check,term));
    }
    aside.append(section);
  });
  const input=element('input');
  input.type='search';
  input.placeholder='检索题名、作者、算法、设备型号及正文';
  input.setAttribute('aria-label','检索研究档案');
  input.value=query;
  input.oninput=()=>{query=input.value;render()};
  const form=group('form','',input,element('button','检索'));
  form.onsubmit=e=>{e.preventDefault();render();input.blur()};
  const sort=element('select',null,'end');
  sort.setAttribute('aria-label','排序');
  sort.add(new Option('首次公开时间从晚到早','published'));
  sort.add(new Option('收录时间从晚到早','added'));
  sort.value=order;
  sort.onchange=()=>{order=sort.value;render()};
  const count=element('strong'),chips=element('div'),list=element('div');
  count.id='count'; chips.id='chips'; list.id='list';
  main.append(aside,group('section','',form,chips,
    group('div','row tools',count,sort,button('导出检索结果',exportResults)),list));
  render();
}
function resetFilters(){filters.clear();query='';show(0)}
function filterRows(){
  const words=query.trim().toLowerCase().split(/\s+/);
  matches=archive.records.filter(r=>words.every(w=>searchText.get(r.id).includes(w)) &&
    [...filters].every(([key,set])=>tags(r,key).some(t=>set.has(t))))
    .sort((a,b)=>b[order].localeCompare(a[order]));
}
function render(){
  filterRows();
  $('#count').textContent='共 '+matches.length+' 条记录';
  $('#chips').replaceChildren();
  for(const [key,set] of filters) for(const t of set){
    $('#chips').append(button(t+' ×',()=>{set.delete(t);if(!set.size) filters.delete(key);show(0)},'active'));
  }
  $('#list').replaceChildren(...matches.map(article));
  if(!matches.length) $('#list').append(element('p','没有符合条件的记录。'),button('清除条件',resetFilters));
}
function article(r,i){
  const by=group('div','by',r.author,element('br'),r.info+'　·　首次公开 '+r.published);
  const meta=element('div',null,'meta');
  for(const k of ['飞行器','GNC 功能','输出量','学习方法']){
    const items=tags(r,k);
    const text=(k==='飞行器'&&r.aircraft)||items.filter(t=>t!=='控制'||items.length===1).join('、')||'—';
    meta.append(group('div','',element('small',k),String(text)));
  }
  const links=element('div',null,'links');
  for(const [k,url] of Object.entries(r.links)){
    if(!/^https?:\/\//i.test(url)) continue;
    const a=element('a',k);
    a.href=url; a.target='_blank'; a.rel='noopener noreferrer';
    links.append(a);
  }
  const full=element('div',null,'full');
  full.hidden=true;
  const more=button('查看研究详情 ＋',()=>{
    if(!full.childElementCount){
      for(const [key,value] of Object.entries(r.details)) full.append(element('h3',key),element('p',value));
      full.append(element('small',[...tags(r,'收录方式'),'收录日期 '+r.added].join('　·　')));
    }
    full.hidden=!full.hidden;
    more.textContent=full.hidden?'查看研究详情 ＋':'收起详情 −';
    more.setAttribute('aria-expanded',!full.hidden);
  },'end');
  links.append(more);
  return group('article','',element('div',String(i+1).padStart(2,'0'),'num'),
    group('div','',element('h2',r.title),element('div',r.en,'en'),by,meta,element('p',r.abstract),links,full));
}
function table(head,body){
  const row=(arr,tag)=>group('tr','',...arr.map(v=>element(tag,v)));
  return group('table','',group('thead','',row(head,'th')),group('tbody','',...body.map(arr=>row(arr,'td'))));
}
function compare(){
  main.append(element('h2','项目对比'),group('p','','按当前检索结果比较。',button('返回研究档案',()=>show(0))));
  if(!matches.length) return main.append(button('清除检索条件并显示所有研究',resetFilters));
  const keys=new Set(matches.flatMap(r=>Object.keys(r.details)));
  const wrapper=element('div'); wrapper.id='comparison';
  wrapper.append(table(['项目',...matches.map(r=>r.title)],[
    ...archive.vocabulary.slice(0,10).map(([key])=>[key,...matches.map(r=>tags(r,key).join('、')||'—')]),
    ...[...keys].map(key=>[key,...matches.map(r=>Object.hasOwn(r.details,key)?r.details[key]:'—')])]));
  main.append(wrapper);
}
function exportResults(){
  const a=element('a');
  a.download='GNC_AI_selection.json';
  a.href=URL.createObjectURL(new Blob([JSON.stringify(matches,null,2)],{type:'application/json'}));
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
