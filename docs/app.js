'use strict';
const $ = s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const paths={
 globe:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2c6 6 6 14 0 20-6-6-6-14 0-20Z',
 stop:'M6 6h12v12H6z',
 chat:'M21 11.5a8.5 8.5 0 0 1-9 8.5 10 10 0 0 1-4-.8L3 21l1.4-4.9A8.7 8.7 0 0 1 3 11.5a9 8.5 0 0 1 18 0ZM8 10h8m-8 4h5',
 book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
 file:'M6 3h8l5 5v13H5V3zm8 0v6h5M9 13h6m-6 4h4',
 users:'M15 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m10-13a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Zm4-3a3.5 3.5 0 0 1 0 7m1 3a4 4 0 0 1 4 4v2',
 plus:'M12 5v14M5 12h14', close:'m6 6 12 12M6 18 18 6',down:'m6 9 6 6 6-6',right:'m9 6 6 6-6 6', arrow:'M5 12h14m-6-6 6 6-6 6',up:'M12 20V4m-7 7 7-7 7 7', 
 edit:'M14 5 4 15l-1 6 6-1L20 9l-5-5Zm1-1 2-2 5 5-2 2M4 15l5 5',
 filter:'M3 7h5m4 0h9M3 17h10m4 0h4M8 4h4v6H8zM13 14h4v6h-4z',
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 5v2',
 shield:'m12 2 8 3v6q0 7-8 11-8-4-8-11V5zM8 11l3 3 5-5',
 spark:'M10 3q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9Zm9-2v6m-3-3h6',
 search:'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Zm-2 6 5 5',
 wallet:'M19 8V5a2 2 0 0 0-2-2H6a3 3 0 0 0-3 3v12q0 2 2 2h16V8H6a3 3 0 0 1-3-3m18 7h-6v4h6',
 health:'M20 12Q12 21 12 21T4 12C-2 4 7 0 12 6 17 0 26 4 20 12ZM7 12h3l2-4 2 7 1-3h2',
 home:'m2 11 10-9 10 9M5 9v12h14V9m-9 12v-7h4v7',
 link:'M13 4h7v7m0-7L9 15M9 5H4v15h15v-5',
 download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
 layers:'m2 7 10-5 10 5-10 5L2 7Zm0 5 10 5 10-5M2 17l10 5 10-5',
 pin:'M20 10q0 5-8 12-8-7-8-12a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
};
const icon=k=>`<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
$$('i[data-icon]').forEach(e=>e.outerHTML=icon(e.dataset.icon));
const esc=v=>String(v??'').replace(/[&<>"']/g,t=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[t]));
const yuan=v=>v==null?'待确认':'¥ '+v.toLocaleString('zh-CN',{maximumFractionDigits:2});
const tag=(v,c='')=>`<span class="tag ${c}">${esc(v)}</span>`;
const companyNames=['中国人保','中国平安','阳光保险'],topics=['医疗','长期医疗','意外','家财','责任','重疾','寿险','养老'];
const company=c=>`<span class="corp c${companyNames.indexOf(c)}">${esc(c)}</span>`;
const demoUrl=(id,n)=>{const row=demoRows.find(p=>p.id===id);return row?.source_format==='PDF'&&row.source?row.source+'#page='+Number(n):row?.sale_source||''};
const pdf=(id,n,txt)=>`<a class="pdf" href="${esc(demoUrl(id,n))}" target="_blank" rel="noopener noreferrer" title="页码按阅读版标注。DOCX 版本链接指向官网目录。">${esc(txt||'第 '+n+' 页')} ${icon('link')}</a>`;
const detailBtn=(id,title)=>`<button class="text" data-product="${esc(id)}">${esc(title||'查条款')}${icon('right')}</button>`;
const opts=(values,v)=>values.map(x=>`<option value="${esc(x[0])}" ${x[0]===v?'selected':''}>${esc(x[1])}</option>`).join('');
let state={},result=null,stats=null,busy=false,cloud=false,offset=0,picked=new Map(),searchId=0,toastTimer;
const modal=$('#modal'),body=$('#body');
function toast(t){$('#toast').textContent=t;$('#toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,3800)}
function popup(title,html,wide=false){
  $('#modaltitle').textContent=title;body.innerHTML=html;modal.classList.toggle('wide',wide);
  if(!modal.open)modal.showModal();body.scrollTop=0;
}
$('#close').onclick=()=>modal.close();
async function api(path,data){
  if(PAGE_DEMO)return demoApi(path,data);
  const response=await fetch('/api/'+path,data?{method:'POST',headers:{'Content-Type':'application/json',...(auth?{'X-Agent-Session':auth}:{})},body:JSON.stringify(data)}:{});
  const r=await response.json();
  if(!response.ok)throw Error(r.error||'服务暂时不可用');
  return r;
}
function failure(e){toast(e.message==='Failed to fetch'?'无法连接本机服务，请重新启动应用。':e.message)}
function nav(page){
  $$('.view').forEach(v=>v.hidden=v.id!==page);
  $$('[data-nav]').forEach(e=>e.classList.toggle('active',e.dataset.nav===page));
  if(page==='catalog')search(offset);
  if(page==='report')report();
  window.scrollTo(0,0);
}
const starters=[
 ['wallet','试试三口之家','载入 2 份保单，算算还能花多少'],
 ['health','比较住院医疗','一家三口，想了解住院医疗险'],
 ['shield','给家人买意外险','给孩子买意外险，摔伤能报销吗？'],
 ['book','研究示例','比较住院医疗与长期医疗的续保条件']
];
$('#prompts').innerHTML=starters.map(([k,t,q],i)=>`<button class="starter" data-ask="${esc(q)}"><span class="tile t${i}">${icon(k)}</span><span><b>${t}</b><small>${q}</small></span>${icon('arrow')}</button>`).join('');
function memberText(s){return (s.members||[]).map(p=>p.role+(p.age==null?'':p.age+'岁')).join('、')}
function scopeText(s){return s.scope==='total'?'含旧单':s.scope==='new'?'只算新增':'范围待确认'}
function budgetText(s){return s.budget==null?'待确认':yuan(s.budget)+(s.period==='year'?' / 年':s.period==='month'?' / 月':' · 周期待确认')}
function renderProfile(){
  const s=state,b=result?.budget||{};
  const row=(k,v)=>`<div class="kv"><span>${k}</span><b class="${!v||v==='待确认'?'missing':''}">${esc(v||'待确认')}</b></div>`;
  const members=memberText(s)||(s.household?s.household+' 口人':'');
  const target=[s.who,s.covered?s.covered+' 人':''].filter(Boolean).join(' · ');
  $('#profile').innerHTML=`<div class="kvs">${row('家庭成员',members)}${target?row('本次参保',target):''}${row('保障需求',s.goals?.join('、')||s.query)}${row('年收入',yuan(s.income))}${row('保费预算',budgetText(s))}${row('旧单年费',yuan(s.old))}${s.region?row('投保地区',s.region):''}</div>
   <div class="budget"><span>每年可新增保费</span><strong>${esc(yuan(b.available))}</strong><small>${b.over?'旧单已超预算 '+yuan(b.over):s.budget==null?'根据预算与旧单年费计算':s.scope==='total'&&s.old==null?'尚缺旧单续费金额':scopeText(s)}</small></div>`;
  $('#summary').textContent=['家庭资料',members||'待补充',b.available!=null?'可新增 '+yuan(b.available):''].filter(Boolean).join(' · ');
  $('#portfolio').innerHTML=`<div class="box-head"><h2>${icon('file')}已有保单 ${s.policies?.length?tag(s.policies.length+' 份'):''}</h2><button class="text" data-policies>${icon(s.policies?.length?'edit':'plus')}${s.policies?.length?'管理':'添加保单'}</button></div>${policyRows(s.policies?.slice(0,2))||'<small class="emptyPolicy">按成员记录保额和年保费</small>'}${s.policies?.length>2?'<button class="text" data-policies>查看全部保单</button>':''}`;
  $('#scopeName').textContent=s.companies?.length&&s.companies.length!==3?s.companies.join('、'):'全部三家公司';
}
function renderLib(){
  const {count,main,pages,reviewed,companies,dates,flags}=stats;
  $('#libraries').innerHTML=`<div class="box-head"><h2>${icon('layers')}条款来源</h2><button class="text" data-nav="catalog">查看全部${icon('right')}</button></div>
  <div class="sources">${companyNames.map(c=>`<button data-lib="${c}">${company(c)}<span>${companies[c]||0} 份${icon('right')}</span></button>`).join('')}</div>
  <div class="dbdate">${count} 份演示摘要 · ${dates.join(' / ')} 快照</div>
  ${flags.length?'<button id="warnings" class="warn">库内有 '+flags.length+' 项待复核</button>':''}`;
  $('#libcount').textContent=`共 ${count} 份主条款选读摘要，按原阅读版标注页码。以完整合同和最新披露为准。`;
  if(flags.length)$('#warnings').onclick=()=>popup('资料校验',flags.map(esc).join('<br>'));
}
function card(c){
  const k=c.key,excluded=c.decision==='条件冲突';
  return `<article class="candidate ${excluded?'excluded':c.priority?'priority':''}">
  <div class="cardtop">${company(c.company)}${c.priority?tag('优先核对'):tag(c.direction,'plain')}${tag(c.decision,excluded?'red':'amber')}</div>
  <button class="ptitle" data-product="${esc(c.id)}">${esc(c.title)}</button>
  <p><b>${esc(k.label)} · </b>${esc(k.note||k.quote)}</p>
  ${c.issues.map(t=>`<small class="warn">${esc(t)}</small>`).join('')}
  <div class="cardbottom">${pdf(c.id,k.page)}${detailBtn(c.id,'条款详情')}</div></article>`;
}
function append(html){
  $('#messages').insertAdjacentHTML('beforeend',html);
  return $('#messages').lastElementChild;
}
function showTurn(r){
  const c=r.cards;
  const groups=[...new Set(c.map(x=>x.direction))];
  const tools=groups.map(g=>{
    const subset=c.filter(x=>x.direction===g);
    return subset.length>1?`<button data-compare="${esc(subset.map(x=>x.id).join('|'))}">${icon('layers')}${esc(g)}条款对比</button>`:'';
  }).join('');
  return `<div class="answer"><div class="speaker"><img alt="" src="./logo.svg">安家<span>${r.engine==='openai'?esc(r.model)+(r.research?' · 联网研究':' · OpenAI'):PAGE_DEMO?'本地演示 · 规则初筛':'本地条款初筛'}</span></div>
    ${r.skills?.length?'<div class="used">'+r.skills.map(v=>tag(v)).join('')+'</div>':''}
    ${r.notice?`<small class="modelnote">${esc(r.notice)}</small>`:''}
    ${r.engine==='openai'?aiText(r):`<p class="speech">${esc(r.reply)}</p>`}${draftView(r.draft)}
    ${c.length?`<div class="candidates">${c.map(card).join('')}</div><div class="mini">${tools}<button data-nav="report">${icon('file')}复核清单</button></div><small class="caveat">${esc(r.checks)}</small>`:''}
    <p class="follow">${esc(r.question)}</p>
    <div class="suggestions">${r.suggestions.map(t=>`<button data-ask="${esc(t)}">${esc(t)}</button>`).join('')}</div></div>`;
}

function sampleCase(){
  if(busy)return;
  const load=()=>{Object.values(memory).forEach(a=>a.length=0);nav('chat');send('',JSON.parse(JSON.stringify(familyCase)),'虚构示例 · 我们一家三口，年收入 30 万元，年总预算 1.2 万元，已有两份保单，想补住院医疗。')};
  if(result){
    popup('载入家庭示例','<p>示例将替换当前家庭资料和保单，历史消息仍保留在本页。</p><div class="formfoot"><button id="confirmCase" class="primary">载入示例</button></div>');
    $('#confirmCase').onclick=()=>{modal.close();load()};
  }else load();
}
async function send(message,edited=null,caption='已更新家庭资料'){
  if(busy||(!message&&!edited))return;
  if(message&&/sk-[\w-]{12,}/.test(message)){toast('请在连接窗口填写密钥，不要在聊天中发送。');return}
  if(message&&!hasAI()&&skill!=='auto'){$('#input').value=message;settings();return}
  const ai=hasAI()&&!!message;
  busy=true;$('#send').disabled=true;$('#welcome').hidden=true;$('#stop').hidden=!ai;$('#send').hidden=ai;
  const bubble=append(`<div class="you">${esc(message||caption)}</div>`);
  const thinking=append('<div class="thinking">'+(ai?'正在请求 OpenAI…':'正在核对本机条款…')+'</div>');
  $('#stream').scrollTop=$('#stream').scrollHeight;
  try{
    const r=ai?await askAI(message,thinking):await api('chat',{state:edited||state,message});
    result=r;state=r.state;renderProfile();thinking.remove();
    append(showTurn(r));
    const stream=$('#stream'),from=Math.max(0,bubble.offsetTop-18),end=stream.scrollHeight-stream.clientHeight;
    stream.scrollTop=end-from<20?end:from;
    if(!$('#report').hidden)report();
  }catch(e){
    thinking.remove();bubble.remove();if(message&&!$('#input').value)$('#input').value=message;
    append(`<div class="failure">${esc(e.name==='AbortError'?'本次请求已停止。':e.message==='Failed to fetch'?'本机服务连接中断。':e.message)}${ai?'<button class="text" data-settings>连接设置</button>':''}</div>`);
    $('#stream').scrollTop=$('#stream').scrollHeight;
  }finally{busy=false;controller=null;$('#send').disabled=false;$('#send').hidden=false;$('#stop').hidden=true}
}
$('#stop').onclick=()=>controller?.abort();

$('#composer').onsubmit=e=>{e.preventDefault();const v=$('#input').value.trim();if(!v||busy)return;$('#input').value='';send(v)};
$('#input').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('#composer').requestSubmit()}};
$('#new').onclick=()=>{
  if(busy)return;
  if(!result&&!$('#messages').children.length){nav('chat');$('#input').focus();return}
  popup('开始新对话','<p>将清除当前页面的对话和家庭资料。需要保留复核清单时，请先下载。</p><div class="formfoot"><button id="cancel" class="border">取消</button><button id="clear" class="primary">清除并开始</button></div>');
  $('#cancel').onclick=()=>modal.close();$('#clear').onclick=()=>{
    modal.close();state={};result=null;picked.clear();drafts.length=0;
    Object.values(memory).forEach(arr=>arr.length=0);skill='auto';research=false;share=false;
    $('#messages').replaceChildren();$('#welcome').hidden=false;$('#input').value='';renderProfile();nav('chat');updateMode();
  };
};

let auth='',modelName='',research=false,share=false,skill='auto',controller=null;
const memory={chat:[],research:[],profile:[],general:[]}, drafts=[];
const historyKey=()=>research?'research':skill==='general'?'general':share?'profile':'chat';
const hasAI=()=>!!auth&&cloud;
function updateMode(){
  const active=hasAI();
  $('#mode').classList.toggle('linked',active);
  $('#modeText').textContent=active?'OpenAI 已连接':'连接 OpenAI';
  $('#mode').title=active?modelName+' · 模型与隐私设置':'连接 OpenAI API';
  $('#privacy').innerHTML=icon('lock')+(active?'模型与隐私设置':'当前仅在本机处理')+icon('right');
  $('#skillLabel').textContent=skill==='auto'?'自动技能':skill==='general'?'通用对话':(stats?.skills||[]).find(v=>v.name===skill)?.title||'选择技能';
  $('#research').classList.toggle('chosen',research);
  $('#research').setAttribute('aria-pressed',String(research));
  $('#modeHint').textContent=!active?'本地条款筛选 · 连接 OpenAI 开启 AI 对话与联网研究':research?'联网研究 · 仅使用本轮问题与研究记录':modelName+' · '+(share&&skill!=='general'?'已结合家庭资料和保单':'未附带家庭资料');
  $('#input').placeholder=research?'输入要核实的研究问题，例如，比较近两年中国健康险保费变化…':active?'提出问题、继续追问，或指定一个保险技能…':'描述家庭情况以查条款，或连接 OpenAI 自由对话…';
  $('#intro').textContent=active?(research?'已开启联网研究，查询公开来源并核对出处。':'可以自由对话，也可以让我查阅三家公司的保险条款。'):'可直接查条款，连接 OpenAI 后可自由提问并联网研究。';
  $('#scope').hidden=research||skill==='general';
  if(PAGE_DEMO){
    $('#modeText').textContent='演示说明';
    $('#mode').title='演示说明与 AI 运行方式';
    $('#modeHint').textContent='交互演示 · 使用示例数据，无需 API 密钥';
    $('#input').placeholder='试试“年总预算 1.2 万，旧单续费 3000 元，想保住院医疗”…';
    $('#intro').textContent='从一份家庭样例开始，比较三家公司的保障和限制。';
    $('#skillLabel').textContent='演示场景';
    $('#research').innerHTML=icon('book')+'研究示例';
    $('#privacy').innerHTML=icon('lock')+'演示数据仅在当前页面保留'+icon('right');
  }
}
function forget(){
  if(auth)fetch('/api/disconnect',{method:'POST',headers:{'Content-Type':'application/json','X-Agent-Session':auth},body:'{}',keepalive:true}).catch(()=>{});
  auth='';cloud=false;research=false;share=false;modelName='';skill='auto';
  Object.values(memory).forEach(arr=>arr.length=0);
}
window.addEventListener('pagehide',()=>{forget();updateMode()});
function settings(wantResearch=false){
  if(PAGE_DEMO){
    popup('关于交互演示',`<div class="copy"><h3>在浏览器里体验家庭保险咨询</h3><p>本页使用可交互的本地规则和 14 份选读摘要，输入不会上传。保单示例及金额均为虚构。研究示例仅演示如何比较来源。</p><h3>使用真实的 OpenAI 对话</h3><p>下载仓库，在项目根目录运行 <code>python app.py --open</code>，再在本机网页点击“连接 OpenAI”。可使用多轮对话、保险技能、条款检索和联网研究。</p><div class="hint">GitHub Pages 公开页面不接受密钥。请勿将密钥或个人保单提交到仓库。</div><div class="formfoot"><button class="primary" id="tryDemo">体验三口之家</button></div></div>`);
    $('#tryDemo').onclick=()=>{modal.close();sampleCase()};return;
  }
  if(busy)return;
  const connected=hasAI();
  popup('OpenAI API 设置',`<div class="connect">
  <div class="provider">${icon('spark')}<div><b>${connected?'已验证 · '+esc(modelName):'连接 OpenAI'}</b><small>${connected?'当前会话可以直接与 AI 对话。':'连接后可多轮对话、调用保险技能、检索条款和联网研究。'}</small></div></div>
  <form id="linkForm" autocomplete="off">
  ${connected?'':`<label>API 密钥<input id="apiKey" type="password" spellcheck="false" maxlength="512" autocomplete="off" ${stats?.cloud?'':'required'} placeholder="${stats?.cloud?'留空使用本机 OPENAI_API_KEY':'sk-…'}"></label>
  <div class="keyhint"><span>只在本机服务内存中临时使用</span><a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer">管理密钥 ${icon('link')}</a></div>
  <label>模型名称<input id="apiModel" required maxlength="100" autocomplete="off" spellcheck="false" value="${esc(stats?.defaultModel||'gpt-4.1-mini')}"></label>
  <small>须支持 Responses API 和函数调用。联网研究还需支持 web_search。</small>`}
  <label class="consent"><input type="checkbox" id="share" ${share?'checked':''}><span><b>结合家庭资料与已有保单</b><small>开启后，咨询时会发送资料、保单明细和预算。联网研究和通用对话不附带这些资料。</small></span></label>
  <div class="hint">连接测试会向 OpenAI 发送一条简短请求。对话会提交当前消息、同模式最近 6 轮记录、使用的技能和相关条款摘录。联网研究还会检索公开网页。API 调用可能产生费用，请使用代称，避免提交身份或病历信息。</div>
  <p role="alert" class="warn" id="connectError"></p>
  <div class="formfoot">${connected?'<button type="button" id="unlink" class="border">断开连接</button>':'<button type="button" class="border" id="keepLocal">继续本地使用</button>'}
  <button class="primary" id="verify" type="submit">${connected?'保存设置':'测试并连接'}</button></div></form></div>`);
  if(connected)$('#unlink').onclick=()=>{forget();updateMode();modal.close();toast('已切换到本地条款筛选')};
  else $('#keepLocal').onclick=()=>modal.close();
  $('#linkForm').onsubmit=async e=>{
    e.preventDefault();
    const form=e.target,button=$('#verify'),note=$('#connectError'),sharing=$('#share').checked;
    note.textContent='';
    if(!connected){
      const key=$('#apiKey').value.trim(),model=$('#apiModel').value.trim();
      button.disabled=true;button.textContent='正在验证模型…';
      try{
        const data=await api('connect',{key,model});
        if(!form.isConnected||!modal.open){
          await fetch('/api/disconnect',{method:'POST',headers:{'Content-Type':'application/json','X-Agent-Session':data.token},body:'{}'});return;
        }
        auth=data.token;modelName=data.model;cloud=true;$('#apiKey').value='';
      }catch(err){
        note.textContent=err.message;button.disabled=false;button.textContent='重新测试';return;
      }
    }
    share=sharing;
    if(wantResearch)research=true;
    updateMode();modal.close();toast(connected?'设置已保存':'已收到 OpenAI 测试回复，可以开始对话');$('#input').focus();
  };
}
$('#mode').onclick=$('#modeHint').onclick=$('#privacy').onclick=()=>settings();
$('#research').onclick=()=>{
  if(PAGE_DEMO){send('研究示例，比较住院医疗与长期医疗的续保条件');return}
  if(busy)return;
  if(!hasAI()){settings(true);return}
  research=!research;updateMode();$('#input').focus();
};
$('#skill').onclick=()=>{
  if(PAGE_DEMO){
    const cases=['试试三口之家','只给孩子买意外险，摔伤能报销吗？','只给65岁的父亲首次投保住院医疗','比较三家家庭财产险','比较三家家庭责任险','研究示例，比较两类医疗险的续保条件'];
    popup('选择演示场景','<div class="skillgrid cases">'+cases.map(t=>`<button data-case="${esc(t)}">${esc(t)} ${icon('right')}</button>`).join('')+'</div>');
    $$('[data-case]').forEach(btn=>btn.onclick=()=>{modal.close();const t=btn.dataset.case;t===cases[0]?sampleCase():send(t)});return;
  }
  if(busy)return;
  const list=[{name:'auto',title:'自动选择',description:'按问题调用所需的保险技能，也可以一般对话。'},
  {name:'general',title:'通用对话',description:'不调用保险技能，单独讨论其他话题。'},...(stats?.skills||[])];
  popup('选择技能',`<p class="hint">从本机读取了 ${list.length-2} 个保险技能。${hasAI()?'可以手动指定技能，或交给模型判断。':'连接 OpenAI 后可直接调用。'}</p><div class="skillgrid">${list.map(x=>`<button class="${x.name===skill?'selected':''}" data-skill="${esc(x.name)}"><b>${esc(x.title)}</b><small>${esc(x.description)}</small></button>`).join('')}</div>`,true);
  $$('[data-skill]').forEach(btn=>btn.onclick=()=>{
    const next=btn.dataset.skill;
    modal.close();skill=next;updateMode();
    if(!hasAI()&&next!=='auto'){settings();return}
    $('#input').focus();
  });
};
async function askAI(message,progress){
  const channel=historyKey();
  controller=new AbortController();
  const res=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json','X-Agent-Session':auth},
    signal:controller.signal,body:JSON.stringify({state,message,cloud:true,stream:true,skill,share,research,history:memory[channel]})});
  if(!res.ok){
    const err=(await res.json()).error||'请求未完成';
    if(/重新验证|密钥无效/.test(err)){forget();updateMode()}
    throw Error(err);
  }
  const reader=res.body.getReader(),decoder=new TextDecoder();
  let buf='',reply;
  while(true){
    const {value,done}=await reader.read();
    buf+=decoder.decode(value,{stream:!done});
    const lines=buf.split('\n');buf=lines.pop();
    for(const line of lines){
      if(!line.trim())continue;
      const item=JSON.parse(line);
      if(item.error)throw Error(item.error);
      if(item.step)progress.textContent=item.step+'…';
      if(item.result)reply=item.result;
    }
    if(done)break;
  }
  if(!reply||reply.engine!=='openai')throw Error('没有收到完整的 OpenAI 回答。');
  memory[channel].push({user:message,assistant:reply.reply});
  if(memory[channel].length>6)memory[channel].shift();
  return reply;
}
function citation(x,short=false){
  if(!x)return '';
  const label=short?x.ref:(x.id?x.title+' · 第 '+x.page+' 页':x.title);
  const url=x.id?demoUrl(x.id,x.page):x.url;
  if(!x.id&&!/^https?:\/\//i.test(url||''))return '';
  return `<a target="_blank" rel="noopener noreferrer" class="${short?'ref':'source'}" href="${esc(url)}" title="${esc(x.title)}">${short?'':tag(x.ref)}${esc(label)}${short?'':icon('link')}</a>`;
}
function aiText(r){
  const refs=Object.fromEntries((r.sources||[]).map(x=>[x.ref,x]));
  const inline=t=>esc(t).replace(/\*\*([^\n*]+)\*\*/g,'<strong>$1</strong>').replace(/【([TW]\d+)】/g,(_,k)=>citation(refs[k],true)||'（出处待核）');
  const lines=r.reply.split('\n'),parts=[];
  for(let i=0;i<lines.length;i++){
    const line=lines[i].trim();if(!line)continue;
    if(line.startsWith('|')&&/^\s*\|?[\s:|-]{4,}\|/.test(lines[i+1]||'')){
      const cells=t=>t.trim().replace(/^\||\|$/g,'').split('|').map(v=>inline(v.trim()));
      let html='<div class="aiTable"><table><thead><tr>'+cells(line).map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>';
      i++;
      while(i+1<lines.length&&/^\s*\|/.test(lines[i+1]))html+='<tr>'+cells(lines[++i]).map(v=>'<td>'+v+'</td>').join('')+'</tr>';
      parts.push(html+'</tbody></table></div>');continue;
    }
    const heading=/^#{1,6}\s+/.test(line),v=inline(line.replace(/^#{1,6}\s+/,'').replace(/^[-*] /,'• '));
    parts.push(heading?'<h3>'+v+'</h3>':'<p>'+v+'</p>');
  }
  const src=r.sources?.length?`<details class="references" ${r.research?'open':''}><summary>${icon('book')}查看依据 · ${r.sources.length} 处</summary>${r.sources.map(x=>citation(x)).join('')}</details>`:'';
  return '<div class="aiText">'+parts.join('')+'</div>'+src;
}
function draftView(d){
  if(!d)return '';
  const i=drafts.push(d)-1;
  return `<div class="draft"><b>${esc(d.name||d.kind||'保单草稿')} · ${esc(d.insured||'被保险人待填')}</b><p>保额 ${yuan(d.sumInsured)}　年保费 ${yuan(d.premium)}</p>
  <button data-draft="${i}" class="border">检查并录入保单 ${icon('right')}</button></div>`;
}

$('#scope').onclick=()=>{
  popup('选择比较范围',`<p>选择一家或多家保险公司。</p>${companyNames.map(c=>`<label class="check"><input type="checkbox" name="companyChoice" value="${c}" ${!state.companies?.length||state.companies.includes(c)?'checked':''}>${company(c)}</label>`).join('')}<div class="formfoot"><button id="setScope" class="primary">应用范围</button></div>`);
  $('#setScope').onclick=()=>{
    const companies=$$('[name=companyChoice]:checked').map(e=>e.value);
    if(!companies.length){toast('请至少选择一家公司');return}
    modal.close();const s={...state,companies};
    if(result)send('',s,'比较范围改为'+companies.join('、'));else{state=s;renderProfile()}
  };
};


function policyRows(rows,compact=false){
  if(!rows?.length)return '';
  return `<div class="policyRows">${rows.map(p=>`<article>
  <b>${esc(p.name||p.kind||'保单名称待填')}</b><small>${esc([p.insured||'被保险人待填',p.company,p.kind,p.basis,p.term].filter(Boolean).join(' · '))}</small>
  <div><span>保额 <strong>${yuan(p.sumInsured)}</strong></span><span>年保费 <strong>${yuan(p.premium)}</strong></span></div></article>`).join('')}</div>`;
}
function policyForm(p={}){
  const input=(k,label,placeholder,n=false,max=32)=>`<label>${label}<input data-field="${k}" placeholder="${placeholder}" value="${esc(p[k])}" ${n?'type="number" min="0" max="1000000000" step="0.01" inputmode="decimal"':'maxlength="'+max+'"'} ${k==='insured'?'list="insuredList"':''}></label>`;
  return `<div class="policyform">
    <div class="sectiontitle"><b class="index"></b><button type="button" class="text warn" data-del>移除</button></div>
    <div class="fields">${input('name','保单名称','产品全称或简称',false,80)}${input('insured','被保险人','本人、孩子或全家')}
    ${input('company','保险公司','如中国人保',false,50)}${input('kind','险种','如医疗险、重疾险',false,20)}
    ${input('sumInsured','保额（元）','如 500000',true)}${input('premium','年保费（元）','如 3000',true)}
    ${input('basis','保额口径','个人、家庭共享等',false,16)}${input('term','保障期限','如保障至 60 岁')}</div></div>`;
}
function syncPolicies(){
  const elements=$$('.policyform'),fee=$('#profileform [name=old]');
  let cents=0,missing=0;
  elements.forEach((el,i)=>{
    el.querySelector('.index').textContent='保单 '+(i+1);
    const money=el.querySelector('[data-field=premium]').value;
    if(!money)missing++;else cents+=Math.round(Number(money)*100);
  });
  if(elements.length){
    fee.readOnly=true;fee.value=missing?'':String(cents/100);fee.placeholder='待补齐各单年保费';
    $('#policyTotal').textContent=missing?'有 '+missing+' 份年保费未填，合计待确认':'已列保单年费合计 '+yuan(cents/100);
  }else{
    if(fee.readOnly)fee.value='';
    fee.readOnly=false;fee.placeholder='没有旧单填 0';$('#policyTotal').textContent='也可以只填下方的旧单年费合计。';
  }
}
function initPolicies(toPolicies,draft){
  const holder=$('#policies');
  holder.innerHTML=(state.policies||[]).map(p=>policyForm(p)).join('');
  function add(p){
    if($$('.policyform').length>=50){$('#policyTotal').textContent='最多填写 50 份保单';return}
    holder.insertAdjacentHTML('beforeend',policyForm(p));
    syncPolicies();holder.lastElementChild.scrollIntoView({block:'center'});
  }
  $('#addPolicy').onclick=()=>add({});
  holder.addEventListener('input',syncPolicies);
  holder.addEventListener('click',e=>{
    const btn=e.target.closest('[data-del]');
    if(btn){btn.closest('.policyform').remove();syncPolicies()}
  });
  syncPolicies();
  if(draft)add(draft);
  else if(toPolicies){
    if(!holder.children.length)add({});
    $('#policyHeader').scrollIntoView({block:'start'});
  }
}
function readPolicies(){
  return $$('.policyform').map(el=>Object.fromEntries(Array.from(el.querySelectorAll('[data-field]')).map(x=>[x.dataset.field,x.value.trim()]))).filter(p=>Object.values(p).some(Boolean));
}
function edit(toPolicies=false,draft=null){
  if(busy)return;
  const s=state;
  const field=(label,key,placeholder='',n=false)=>`<label>${label}<input name="${key}" value="${esc(s[key])}" placeholder="${esc(placeholder)}" ${n?'type="number" min="0" max="1000000000" step="0.01"':'maxlength="50"'}></label>`;
  const select=(label,key,choices)=>`<label>${label}<select name="${key}">${opts([['','待确认'],...choices],s[key])}</select></label>`;
  const member=(p={})=>`<div class="person"><input value="${esc(p.role)}" placeholder="代称，如本人" maxlength="8" aria-label="成员代称" pattern="[一-龥A-Za-z0-9]{1,8}"><input value="${esc(p.age)}" placeholder="周岁" aria-label="年龄" type="number" min="0" max="120"><button type="button" data-remove aria-label="移除成员">${icon('close')}</button></div>`;
  popup('编辑家庭资料',`<form id="profileform">
  <p class="hint">仅填写已确认的信息。请使用代称，未知金额留空。</p>
  <div class="sectiontitle"><h3>家庭成员</h3><button type="button" class="text" id="addPerson">${icon('plus')}添加成员</button></div>
  <div id="people">${s.members?.length?s.members.map(member).join(''):member()}</div>
  <div class="fields"><label>家庭人数<input name="household" type="number" min="1" max="50" value="${esc(s.household)}"></label><label>本次实际参保人数<input name="covered" type="number" min="1" max="50" value="${esc(s.covered)}"></label>
  ${field('本次保障对象','who','全家、本人或成员代称')}${select('投保类型','application',[['首次','首次投保'],['续保','续保']])}
  ${field('投保地区','region','城市')}${field('基本医保','social','如全家都有医保')}${field('职业情况','occupation','按成员简述')}</div>
  <h3>保障方向</h3><div class="choices">${topics.map(x=>`<label><input type="checkbox" name="goals" value="${x}" ${s.goals?.includes(x)?'checked':''}>${x}</label>`).join('')}</div>
  <div id="policyHeader" class="sectiontitle"><h3>已有保单</h3><button type="button" id="addPolicy" class="text">${icon('plus')}添加保单</button></div>
  <small>每份保留的保单只录一次。保额和年保费分开填，明细将替代旧单年费合计。${s.old!=null&&!s.policies?.length?'原手填合计为 '+esc(yuan(s.old))+'。':''}</small>
  <datalist id="insuredList">${(s.members||[]).map(p=>`<option value="${esc(p.role)}"></option>`).join('')}<option value="全家"></option></datalist>
  <div id="policies"></div><div id="policyTotal"></div>
  <h3>家庭收支</h3><div class="fields">${field('年收入（元）','income','',true)}${field('保费预算（元）','budget','',true)}
  ${select('预算周期','period',[['year','每年'],['month','每月']])}${select('预算范围','scope',[['total','总预算，含旧单'],['new','只算新增']])}${field('旧单年费（元）','old','没有旧单填 0',true)}</div>
  <div class="formfoot"><button type="submit" class="primary">保存并重新筛选</button></div></form>`);
  initPolicies(toPolicies,draft);
  $('#addPerson').onclick=()=>{if($$('.person').length<12)$('#people').insertAdjacentHTML('beforeend',member())};
  $('#profileform').onsubmit=e=>{
    e.preventDefault();const fd=new FormData(e.target);
    const members=$$('.person').map(el=>({role:el.children[0].value.trim(),age:el.children[1].value})).filter(p=>p.role||p.age);
    if(members.some(m=>!m.role)||new Set(members.map(m=>m.role)).size<members.length){toast('请用不同代称区分每位成员');return}
    const policies=readPolicies();
    const revised={...s,...Object.fromEntries(fd),members,policies,goals:fd.getAll('goals'),focus:'',query:''};
    if(policies.some(p=>!p.name||!p.insured)){
      $('#policyTotal').textContent='请为每份保单填写名称和被保险人代称。';$('#policyTotal').scrollIntoView({block:'center'});return;
    }
    if(!policies.length&&$$('.policyform').length)revised.old=null;
    if(revised.who==='全家'&&revised.household){
      if(revised.covered&&revised.household!==revised.covered){toast('选择全家时，请核对家庭人数和参保人数');return}
      revised.covered=revised.household;
    }
    modal.close();nav('chat');send('',revised);
  };
}
function renderSelections(total){
  $('#resultinfo').innerHTML=`<span>找到 <b>${total}</b> 份条款</span>${picked.size?`<span>已选 ${picked.size} 份</span>${Array.from(picked).map(([id,n])=>`<button data-unpick="${esc(id)}">${esc(n)}${icon('close')}</button>`).join('')}`:'<span>勾选 2 至 3 份条款进行对比</span>'}`;
  $('#compare').disabled=picked.size<2;
  $('#compare').textContent='对比条款 ('+picked.size+'/3)';
}
let total=0;
async function search(from=0){
  const seq=++searchId;
  const form=new FormData($('#filters'));offset=from;
  try{
    const r=await api('search',{...Object.fromEntries(form),offset,full:form.has('full')});
    if(seq!==searchId)return;
    total=r.total;renderSelections(total);
    $('#results').innerHTML=r.items.map(x=>`<div class="librow">
    <input type="checkbox" aria-label="选择 ${esc(x.title)}" data-pick="${esc(x.id)}" data-name="${esc(x.title)}" ${picked.has(x.id)?'checked':''}>
    ${company(x.company)}<div class="rowinfo"><button class="ptitle" data-product="${esc(x.id)}">${esc(x.title)}</button><small>${esc(x.id)}　·　${esc(x.family_category)}　·　原件 ${x.pdf_pages} 页 ${x.extra?'　·　补充库':''}</small>
    ${x.hit?`<p>${pdf(x.id,x.hit.page)} ${esc(x.hit.quote)}</p>`:''}</div>
    ${tag(x.clause_type,x.clause_type==='主条款'?'':'plain')}${detailBtn(x.id,'查看')}</div>`).join('')||'<div class="empty">未检索到条款。尝试缩短关键词，或勾选“搜摘要”。</div>';
    $('#pager').innerHTML=total>12?`<button class="border" id="prev" ${from?'':'disabled'}>上一页</button>${1+Math.floor(from/12)} / ${Math.ceil(total/12)}<button class="border" id="next" ${from+12<total?'':'disabled'}>下一页</button>`:'';
    if($('#prev')){$('#prev').onclick=()=>search(from-12);$('#next').onclick=()=>search(from+12)}
    window.scrollTo(0,0);
  }catch(e){failure(e)}
}
$('#filters').onsubmit=e=>{e.preventDefault();search()};
$('#filters').onreset=()=>setTimeout(()=>search(),0);
$('#filters').onchange=e=>{if(e.target.name!=='q')search()};
$('#results').onchange=e=>{
  const d=e.target.dataset;
  if(!d.pick)return;
  if(e.target.checked){
    if(picked.size===3){e.target.checked=false;toast('一次最多对比 3 份条款');return}
    picked.set(d.pick,d.name);
  }else picked.delete(d.pick);
  renderSelections(total);
};
$('#compare').onclick=()=>compare(Array.from(picked.keys()));
function link(url,label){return /^https?:\/\//i.test(url||'')?`<a class="text" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label} ${icon('link')}</a>`:''}
const evidence=(id,f)=>`<section class="fact"><div>${f.label?`<b>${esc(f.label)}</b>`:''}${pdf(id,f.page)}</div>${f.note?`<p>${esc(f.note)}</p>`:''}${f.quote?`<blockquote>${esc(f.quote)}</blockquote>`:''}</section>`;
async function product(id,q=''){
  try{
    const x=await api('product',{id,q});
    popup('条款详情',`<div class="detail">
      <div class="line">${company(x.company)}${tag(x.clause_type)}${tag(x.reviewed?'已选读':'自动检索','plain')}</div>
      <h2>${esc(x.name)}</h2><small>${esc(x.insurer)} · ${esc(x.as_of)} 快照</small>
      <p class="meta">${esc([x.id,x.version,x.registration_no,x.family_category,x.pdf_pages+' 页'].filter(Boolean).join('　·　'))}</p>
      <div class="line">${link(x.source,'官网原件 · '+x.source_format)}${link(x.sale_source,'披露目录')}</div>
      <p class="hint">${x.clause_type==='附加条款'?'附加条款需核对适用主险，不能独立作为方案。':''}${x.text_method?.includes('OCR')?'文字由 OCR 识别，请逐字核实。':''}${x.source_format==='DOCX'?'阅读版由官方 DOCX 转为 PDF。':''}本演示仅展示条款选读摘要及原资料页码，部分官网链接可能更新。请结合原件上下文、附表及具体计划复核。${esc(x.notes)}</p>
      <form class="within"><input id="intext" placeholder="搜索本份摘要，如免责" value="${esc(q)}" maxlength="80"><button class="primary">查找</button></form>
      ${q?`<h3>摘要命中 ${x.hits.length} 处（最多 20 页）</h3>${x.hits.map(f=>evidence(id,f)).join('')}<button class="text" data-product="${esc(id)}">返回要点</button>`:x.facts.map(f=>evidence(id,f)).join('')}
      </div>`);
    $('.within').onsubmit=e=>{e.preventDefault();product(id,$('#intext').value.trim())};
  }catch(e){failure(e)}
}
async function compare(ids){
  try{
    const products=await Promise.all(ids.map(id=>api('product',{id})));
    const labels=[...new Set(products.flatMap(p=>p.facts.map(f=>f.label)))];
    const mismatch=new Set(products.map(x=>x.category)).size>1;
    popup('逐项对比',`<p class="hint">${mismatch?'所选险种不同，请分别判断适用场景。':''}${products.some(p=>p.clause_type==='附加条款')?'包含附加条款，需另核对主险。':''}未定位的项目仍需查原件。条件为选读摘要，请按页码查阅原件，不能据此确认承保或价格。</p>
    <div class="tablewrap"><table><thead><tr><th>核对项</th>${products.map(p=>`<th>${company(p.company)}<br>${esc(p.title)}<small>${esc(p.id)} · ${esc(p.clause_type)}</small></th>`).join('')}</tr></thead>
    <tbody>${labels.map(l=>`<tr><th>${esc(l)}</th>${products.map(x=>{
      let f=x.facts.find(f=>f.label===l);
      return f?`<td>${esc(f.note||f.quote)}<br>${pdf(x.id,f.page)}</td>`:'<td class="muted">待核对</td>';
    }).join('')}</tr>`).join('')}<tr><th>报价</th>${products.map(()=>'<td>需正式报价</td>').join('')}</tr></tbody></table></div>`,true);
  }catch(e){failure(e)}
}
function report(){
 const panel=$('#report');
 if(!result){
    panel.innerHTML=`<div class="empty">${icon('file')}<h2>还没有本次咨询资料</h2><p>聊聊家人的情况，或直接填写资料生成核对清单。</p><div class="line"><button class="primary" data-nav="chat">开始对话</button><button class="border" data-edit>填写资料</button></div></div>`;return;
 }
 const s=state,b=result.budget;
 const rows=[
  ['了解范围',(s.companies?.length?s.companies:companyNames).join('、')+' · '+stats.dates.join('/')+' 快照'],
  ['家庭成员',memberText(s)||(s.household?s.household+' 人':'')],
  ['投保对象',[s.who,s.covered?s.covered+' 人':'',s.application,s.region].filter(Boolean).join(' · ')],
  ['想解决的风险',[...s.goals,s.query].filter(Boolean).join('、')],
  ['医保与职业',[s.social,s.occupation].filter(Boolean).join(' · ')],
  ['年收入',yuan(s.income)],['保费预算',budgetText(s)+' · '+scopeText(s)],['旧单年费',yuan(s.old)],['可新增年费',yuan(b.available)],
  ['旧单超支',yuan(b.over)],['新增报价与全家合计','缺少对应的正式报价，暂不计算']
 ];
 const pending=['逐人核对年龄口径、关系、投保地区、职业和医保情况，补全已有保单与缺口。','明确必需保额与保障期，核对保障范围、免责、共享额度及主附险关系。','本人按实际问项完成告知。确认在售版本和核保结论，取得同一计划的正式报价后再核算预算。'];
 const scope='仅作投保前初筛。自动候选来自 '+stats.reviewed+' 份已选读主条款，专题检索另列。未覆盖全市场，不能确认实际可售、承保或赔付。';
 panel.innerHTML=`<div class="pagehead"><div><h1>家庭保障复核清单</h1><p>${esc(result.asOf)} · 仅包含当前家庭资料和最近一次筛选</p></div>
 <button class="primary" id="download">${icon('download')}下载清单</button></div>
 ${s.policies?.length?`<div class="box policyReport"><div class="box-head"><h2>已有保单 · ${s.policies.length} 份</h2><button class="text" data-policies>管理保单</button></div>${policyRows(s.policies)}</div>`:''}
 <div class="reportgrid"><div class="box"><div class="box-head"><h2>家庭与预算</h2><button class="text" data-edit>编辑</button></div>
 ${rows.map(([k,v])=>`<div class="kv"><span>${k}</span><b>${esc(v||'待确认')}</b></div>`).join('')}</div><div class="box"><h2>本轮核对结果</h2>
 ${result.engine==='openai'?aiText(result):`<p class="speech">${esc(result.reply||'请继续补充需求。')}</p>`}<p>${esc(result.question)}</p><h3>下一步</h3><ol>${pending.map(p=>`<li>${p}</li>`).join('')}</ol><p class="hint">${scope}</p></div></div>
 <div class="candidates">${result.cards.map(card).join('')}</div>`;
 $('#download').onclick=async()=>{
   try{
    const lines=['# 家庭保障复核清单',result.asOf,scope,'## 家庭与预算',...rows.map(([k,v])=>'- '+k+'　'+(v||'待确认')),'## 核对结果',result.reply,result.question];
    if(s.policies.length)lines.push('## 已有保单',...s.policies.map(p=>[p.name,p.company,p.kind,'被保险人 '+p.insured,'保额 '+yuan(p.sumInsured),'年保费 '+yuan(p.premium),p.basis,p.term].filter(Boolean).join(' · ')));
    if(result.sources?.length)lines.push('## AI 引用依据',...result.sources.map(x=>'【'+x.ref+'】'+x.title+' '+(x.url||x.id+' PDF 第 '+x.page+' 页')));
    for(const c of result.cards){
      const x=await api('product',{id:c.id});
      lines.push('### '+c.name+'（'+c.decision+'）',[x.insurer,x.id,x.version,x.registration_no,x.as_of].filter(Boolean).join(' · '),...c.issues);
      for(const f of x.facts)lines.push('- '+f.label+'（PDF 第 '+f.page+' 页）　'+(f.note||'自动定位')+'\n  演示摘要　'+(f.quote||f.note));
      lines.push('官网原件　'+x.source,'披露目录　'+x.sale_source);
    }
    lines.push('## 待办',...pending.map(p=>'- '+p));
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob(['\ufeff'+lines.join('\r\n\r\n')],{type:'text/plain;charset=utf-8'}));
    a.download='家庭保障复核清单-'+result.asOf+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
   }catch(e){failure(e)}
 };
}
document.addEventListener('click',e=>{
 const el=e.target.closest('button');if(!el||el.disabled)return;
 const d=el.dataset;
 if(d.nav)nav(d.nav);
 if(d.ask){
    if(d.ask.startsWith('载入 2 份'))sampleCase();
   else if(d.ask.startsWith('比较住院医疗与长期医疗'))send(PAGE_DEMO?'研究示例，'+d.ask:'比较住院医疗的续保条件');
   else send(d.ask);
 }
 if('edit' in d)edit();
 if('policies' in d)edit(true);
 if('settings' in d)settings();
 if('draft' in d)edit(true,drafts[Number(d.draft)]);
 if('remove' in d)el.closest('.person').remove();
 if(d.product)product(d.product);
 if(d.compare)compare(d.compare.split('|'));
 if(d.lib){$('#filters').reset();$('#filters').elements.company.value=d.lib;offset=0;nav('catalog')}
 if(d.unpick){picked.delete(d.unpick);renderSelections(total);$$('[data-pick]').forEach(e=>{if(e.dataset.pick===d.unpick)e.checked=false})}
});
renderProfile();
updateMode();
api('status').then(r=>{stats=r;renderLib();updateMode()}).catch(failure);
