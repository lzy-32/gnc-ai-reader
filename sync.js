'use strict';
const dialog=$('dialog'), source=$('#source'), secret=$('#token'), file=$('#file');
const storageName='gnc-ai-reader-v1';
let database, snapshot, session, busy=false, lastCheck=0;
const timestamp=()=>new Date().toLocaleString('zh-CN',{hour12:false});
const owner=location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i)?.[1];

function connectDB(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(storageName,1);
    request.onupgradeneeded=()=>request.result.createObjectStore('archives');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(Error('本机数据库无法打开。请检查浏览器的存储权限。'));
  });
}
function store(action,value,key='current'){
  return new Promise((resolve,reject)=>{
    const tx=database.transaction('archives',action==='get'?'readonly':'readwrite');
    const db=tx.objectStore('archives');
    const op=action==='put'?db.put(value,key):action==='clear'?db.clear():db[action](key);
    tx.oncomplete=()=>resolve(op.result);
    tx.onabort=()=>reject(Error('本机存储失败，请检查设备剩余空间。'));
  });
}
// Opt-in only. A non-exportable device key prevents plaintext in the archive.
// Scripts served from this origin remain inside the same trust boundary.
const remember=$('#remember');
async function keepConnection(auth){
  if(!remember.checked)return store('delete',null,'connection');
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(auth.token));
  await store('put',{repo:auth.repo,key,iv,encrypted},'connection');
}
async function restoreConnection(){
  const saved=await store('get',null,'connection');
  if(!saved||saved.repo!==snapshot?.repo)return;
  try{
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:saved.iv},saved.key,saved.encrypted);
    session={repo:parseRepo(),token:new TextDecoder().decode(plain)};
    remember.checked=true;
    $('#privacy').hidden=false;
    secret.required=false;
    secret.placeholder='已连接，可直接同步';
    if(navigator.onLine)protect(()=>sync(session));
  }catch{message('请重新输入 GitHub 只读令牌。',true)}
}
remember.onchange=()=>{
  $('#privacy').hidden=!remember.checked;
  if(!remember.checked)protect(async()=>{
    await store('delete',null,'connection');
    message('已移除本机保存的令牌。');
  });
};
function info(){
  $('#local').textContent=snapshot?
    [archive.records.length+' 条记录',archive.date,snapshot.repo||'本地文件','保存于 '+snapshot.time].join(' · '):
    '本机尚未保存研究档案。';
  $('#clear').disabled=busy||!snapshot;
}
function message(text,error=false){
  $('#status').textContent=text;
  $('#status').classList.toggle('error',error);
  $('#notice').textContent=text;
}
function openSync(){
  info();
  dialog.showModal();
}
function chooseFile(){file.click()}
function setBusy(value){
  busy=value;
  for(const el of [source,secret,remember,$('#sync'),$('#import')]) el.disabled=value;
  info();
}
async function protect(fn){
  if(busy)return;
  setBusy(true);
  try{await fn()}
  catch(e){message(e.message+(archive?' 仍使用本机数据。':''),true)}
  finally{setBusy(false)}
}
async function install(text,repo='',etag=''){
  let data;
  try{data=JSON.parse(text.replace(/^\uFEFF/,''))}catch{throw Error('文件不是有效的 JSON。')}
  validateArchive(data);
  const before=new Map((archive?.records||[]).map(r=>[r.id,JSON.stringify(r)]));
  const added=data.records.filter(r=>!before.has(r.id)).length;
  const changed=data.records.filter(r=>before.has(r.id)&&before.get(r.id)!==JSON.stringify(r)).length;
  const missing=before.size+added-data.records.length;
  if(archive&&(missing||archive.date>data.date)){
    if(!confirm('新档案日期为 '+data.date+'，较当前档案缺少 '+missing+' 条原记录。确认替换本机副本？')) throw Error('已取消替换。');
  }
  const next={data,repo,etag,time:timestamp()};
  await store('put',next);
  snapshot=next;
  loadArchive(data);
  info();
  message('已保存 '+data.records.length+' 条记录，新增 '+added+' 条，更新 '+changed+' 条。');
  navigator.storage?.persist?.().catch(()=>{});
}
function parseRepo(){
  const repo=source.value.trim().replace(/^https:\/\/github\.com\//i,'').replace(/\/$/,'').replace(/\.git$/i,'');
  if(!/^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9._-]*$/i.test(repo))throw Error('请填写 GitHub 用户名/仓库名。');
  return repo;
}
async function sync(auth){
  const {repo,token}=auth;
  const headers={Accept:'application/vnd.github.raw+json',Authorization:'Bearer '+token};
  if(snapshot?.repo===repo&&snapshot.etag) headers['If-None-Match']=snapshot.etag;
  message('正在检查 GitHub 数据库…');
  lastCheck=Date.now();
  const ctl=new AbortController();
  const timeout=setTimeout(()=>ctl.abort(),22000);
  let response,body;
  try{
    response=await fetch('https://api.github.com/repos/'+repo+'/contents/GNC_AI.json',{
      headers,signal:ctl.signal,redirect:'error',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
    if(response.ok) body=await response.text();
  }catch{throw Error('无法连接 GitHub，稍后可重试或导入本地文件。')}
  finally{clearTimeout(timeout)}
  if(response.status===304){
    session=auth;
    message('已是最新版本 · '+timestamp());
    return;
  }
  if(!response.ok){
    if([401,403,404].includes(response.status)){
      session=null;
      secret.required=true;
      secret.placeholder='github_pat_…';
    }
    const errors={401:'令牌无效或已过期。',403:'请检查 Contents 只读权限及 GitHub 请求限额。',404:'请核对仓库名、令牌授权和默认分支中的 GNC_AI.json。'};
    throw Error(errors[response.status]||'GitHub 返回 HTTP '+response.status+'。');
  }
  await install(body,repo,response.headers.get('ETag')||'');
  session=auth;
}
function resume(){
  if(session&&!busy&&!dialog.open&&$('#auto').checked&&!document.hidden&&Date.now()-lastCheck>60000)
    protect(()=>sync(session));
}
$('#manage').onclick=openSync;
$('#close').onclick=()=>dialog.close();
dialog.onclose=()=>{secret.value='';secret.required=!session;secret.placeholder=session?'已连接，可直接同步':'github_pat_…'};
$('#connection').onsubmit=event=>{
  event.preventDefault();
  protect(async()=>{
    const repo=parseRepo(), token=secret.value.trim()||(session?.repo===repo?session.token:'');
    if(!token.startsWith('github_pat_')) throw Error('请使用仅授权给数据仓库的 GitHub 细粒度令牌。');
    secret.value='';
    await sync({repo,token});
    try{await keepConnection(session)}
    catch{message('数据已同步，设备无法保存令牌。下次启动请重新输入。',true);return}
    secret.required=false;
    secret.placeholder='已连接，可直接同步';
    if(dialog.open)dialog.close();
  });
};
$('#import').onclick=chooseFile;
file.onchange=()=>{
  const selected=file.files[0]; file.value='';
  if(selected)protect(async()=>{
    await install(await selected.text());
    await store('delete',null,'connection');
    session=null;remember.checked=false;$('#privacy').hidden=true;
    secret.value='';secret.required=true;secret.placeholder='github_pat_…';
    if(dialog.open)dialog.close();
  });
};
$('#clear').onclick=()=>protect(async()=>{
  if(!confirm('清除这台设备上的研究档案及当前连接？GitHub 仓库保持原样。'))return;
  await store('clear');
  remember.checked=false;$('#privacy').hidden=true;
  session=null;snapshot=null;secret.value='';source.value='';loadArchive(null);
  message('已清除本机档案。');
  dialog.close();
});
window.addEventListener('online',resume);
document.addEventListener('visibilitychange',resume);
async function start(){
  $('#manage').disabled=true;
  try{
    database=await connectDB();
    snapshot=await store('get');
    if(snapshot)validateArchive(snapshot.data);
    source.value=snapshot?.repo||(owner?owner+'/gnc-ai-data':'');
    loadArchive(snapshot?.data||null);
    $('#manage').disabled=false;
    await restoreConnection();
  }catch(e){message(e.message||'本机数据读取失败。',true)}
}
start();
$('#offline').textContent='正在准备离线阅读…';
if('serviceWorker' in navigator){
  navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'})
    .then(()=>navigator.serviceWorker.ready)
    .then(()=>{$('#offline').textContent='离线阅读已就绪。外部论文链接和 GitHub 同步需要联网。'})
    .catch(()=>{$('#offline').textContent='离线程序更新失败，请联网后重新打开。'});
}else $('#offline').textContent='当前浏览器未启用离线支持。请通过 HTTPS 或 localhost 打开。';
