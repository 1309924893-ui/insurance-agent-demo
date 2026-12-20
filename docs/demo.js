/* Page-only adapter. No fetch, browser storage, API keys or fabricated web search. */
const PAGE_DEMO = document.documentElement.dataset.runtime === 'static';
const demoRows = DEMO_DATA.products;
const demoSkills = DEMO_DATA.skills;
const familyCase = {
  income:300000,household:3,who:'全家',covered:3,region:'杭州',social:'全员有医保',application:'首次',
  members:[{role:'本人',age:35},{role:'配偶',age:33},{role:'孩子',age:5}],
  budget:12000,scope:'total',period:'year',goals:['医疗'],companies:[],focus:'',query:'',
  policies:[
    {insured:'本人',name:'定期寿险（示例）',company:'',kind:'定期寿险',sumInsured:500000,premium:2200,basis:'个人',term:'20 年'},
    {insured:'孩子',name:'少儿意外险（示例）',company:'',kind:'意外险',sumInsured:100000,premium:800,basis:'个人',term:'1 年'}
  ]
};
function demoApi(path,data={}){
  if(path==='status'){
    const companies={};
    demoRows.forEach(p=>companies[p.company]=(companies[p.company]||0)+1);
    return {count:demoRows.length,main:demoRows.length,pages:demoRows.reduce((a,b)=>a+b.pdf_pages,0),companies,flags:[],reviewed:demoRows.length,dates:[demoRows[0].as_of],skills:demoSkills};
  }
  if(path==='chat')return demoTurn(data.state,data.message);
  const q=(data.q||'').toLowerCase(),match=(x)=>(x.note+x.label).toLowerCase().includes(q);
  if(path==='product'){
    const p=demoRows.find(p=>p.id===data.id);
    if(!p)throw Error('此版本未纳入演示');
    return {...p,hits:q?p.facts.filter(match):[]};
  }
  if(path==='search'){
    const found=demoRows.filter(p=>(!data.company||p.company===data.company)&&(!data.kind||p.category===data.kind)&&
      (!data.clause||p.clause_type===data.clause)&&(!q||[p.id,p.name,p.insurer,p.registration_no,p.version].join('').toLowerCase().includes(q)||data.full&&p.facts.some(match)));
    return {items:found.slice(data.offset,data.offset+12),total:found.length};
  }
  throw Error('静态版不提供在线接口，请在本机启动 Python 版。');
}
function demoTurn(previous,input){
  const s=JSON.parse(JSON.stringify({policies:[],members:[],companies:[],goals:[],focus:'',query:'',...previous}));
  const t=(input||'').normalize('NFKC').replace(/\s+/g,'').replace(/(\d),(?=\d{3}(?!\d))/g,'$1');
  const val=pattern=>{
    const g=t.match(new RegExp('(?:'+pattern+')(?:大概|约|为|每年|每月|改为|改成|调整为|降到|上限|是|续费|年交|一年|年费|:|有){0,4}([0-9]+(?:[.][0-9]{1,2})?)(万|千|[WwKk])?'));
    return g?Number(g[1])*(/[万wW]/.test(g[2]||'')?10000:/[千kK]/.test(g[2]||'')?1000:1):null;
  };
  const change=(k,v)=>{if(v!=null&&Number.isFinite(v)&&v<=1e9)s[k]=v};
  const income=val('年收入|年薪|年入'),cost=val('预算|新增额度|新增保费|每年新增|每月新增');
  change('income',income);
  const sum=val('保额|保险金额|报销上限'),premium=val('年保费|年缴|年交');
  const isOld=/(?:已经买了|有一份|买了|已有|买过|录入|现有)/.test(t)&&(sum!=null||premium!=null)&&!/(?:想买|打算|假设|如果)/.test(t);
  if(!isOld&&!s.policies.length)change('old',val('旧保单|旧单|续费'));
  if(cost!=null){
    change('budget',cost);
    s.period=/每月|月预算/.test(t)?'month':/年/.test(t)?'year':s.period||'';
  }
  if(/按年|每年只算|每年总预算|年度总/.test(t))s.period='year';
  if(/每月只算|按月/.test(t))s.period='month';
  if(/新增|不含旧|不包含旧|另算/.test(t))s.scope='new';
  else if(/总预算|含旧|包含旧/.test(t))s.scope='total';
  if(!s.policies.length&&/没有旧|只有医保|无旧|没有商业/.test(t))s.old=0;
  const digits='一二三四五六七八九';
  const num=x=>x==='两'?2:Number(x)||digits.indexOf(x)+1;
  const household=t.match(/(?:一家|我家|全家)([1-9一二三四五六七八九两])[口人]/);
  if(household)s.household=num(household[1]);
  const named=[['配偶','配偶|太太|妻子|丈夫|老公|老婆|爱人'],['孩子','孩子|女儿|儿子|小孩|宝宝'],['父亲','父亲|爸爸|我爸'],['母亲','母亲|妈妈|我妈'],['本人','本人|自己|我']];
  let insured='';
  for(const [role,aliases] of named){
    const m=t.match(new RegExp('(?:'+aliases+')(?:今年)?(\\d{1,3})岁'));
    const rev=t.match(new RegExp('(\\d{1,3})岁的(?:'+aliases+')'));
    if(m||rev){
      const age=Number((m||rev)[1]);
      if(age<=120){
        const p=s.members.find(x=>x.role===role);
        if(p)p.age=age;else s.members.push({role,age});
      }
    }
    if(!insured&&new RegExp('(?:给|为|只保|就保|仅保|只看)(?:\\d+岁的)?(?:'+aliases+')(?!家|们)').test(t))insured=role;
  }
  let draft=null;
  if(isOld){
    const name=t.match(/重疾险|定期寿险|寿险|意外险|医疗险|家财险/);
    draft={insured:insured||(/我有一份|我买了|本人/.test(t)?'本人':''),name:name?.[0]||'',kind:name?.[0]||'',premium,sumInsured:sum};
  }else{
    if(insured){s.who=insured;s.covered=1}
    if(/全家(?:一起)?(?:保|投保|参保|买)|给全家|全家都|^全家$/.test(t)){s.who='全家';s.covered=s.household||null}
    const n=t.match(/([1-9一二三四五六七八九两])人(?:一起|都|同时)?(?:参保|投保|买)|(?:投保|参保)([1-9一二三四五六七八九两])人/);
    if(n)s.covered=num(n[1]||n[2]);
    if(/首次|第一次/.test(t))s.application='首次';
    if(/全家都有医保|都有社保/.test(t))s.social='全员有医保';
    const companies=['中国人保','中国平安','阳光保险'].filter((x,i)=>t.includes(['人保','平安','阳光'][i]));
    if(companies.length)s.companies=companies;
    if(/三家|所有公司|不限公司|全都看/.test(t))s.companies=[];
    const goals=[];
    if(/长期医疗|保证续保的/.test(t))goals.push('长期医疗');
    else if(/住院|医疗|看病|医药费/.test(t.replace('意外医疗','')))goals.push('医疗');
    if(/意外|摔伤|骨折/.test(t))goals.push('意外');
    if(/房屋|自住房|家财|家庭财产|火灾/.test(t))goals.push('家财');
    if(/责任险|家庭责任|第三者/.test(t))goals.push('责任');
    if(/重疾险|定期寿险|养老险/.test(t))goals.push('其他');
    if(goals.length){s.goals=goals;s.focus=''}
    for(const [f,re] of [['免赔',/免赔|起付线/],['免责',/免责|除外|不赔/],['等待期',/等待期/],['续保',/续保|停售/],['投保',/投保年龄|年龄限制/],['家庭',/人数限制|家庭保单/],['可选',/报销|意外医疗|可选/],['保障',/保什么|保障范围/]]){
      if(re.test(t)){s.focus=f;break}
    }
  }
  if(s.policies.length)s.old=s.policies.some(p=>p.premium==null||p.premium==='')?null:s.policies.reduce((total,p)=>total+Math.round(Number(p.premium)*100),0)/100;
  for(const k of ['income','old','budget','covered','household'])s[k]=s[k]==null||s[k]===''?null:Number(s[k]);
  s.members.forEach(p=>{p.age=p.age==null||p.age===''?null:Number(p.age)});
  s.policies.forEach(p=>['premium','sumInsured'].forEach(k=>p[k]=p[k]===''||p[k]==null?null:Number(p[k])));
  const annual=s.budget==null||!s.period?null:Math.round(s.budget*(s.period==='month'?1200:100))/100;
  const free=annual==null?null:s.scope==='new'||s.old===0?annual:s.scope==='total'&&s.old!=null?Math.round((annual-s.old)*100)/100:null;
  const b={annual,available:free==null?null:Math.max(0,free),over:free==null?null:Math.max(0,-free),scope:s.scope,old:s.old};
  const cards=[],notes=[];
  const compareStudy=t.includes('研究示例');
  if(compareStudy){s.goals=['医疗','长期医疗'];s.focus='续保';s.companies=[]}
  for(const p of demoRows){
    if(!s.goals.includes(p.direction)||s.companies.length&&!s.companies.includes(p.company))continue;
    let focus=s.focus,conflict=false;
    const issues=[];
    if(p.id==='CX-100000000036697'&&s.covered&&s.covered<3){
      issues.push('签发时至少需要 3 人参保，本次人数不足。');conflict=true;focus='家庭';
    }
    if(p.id==='SX-AHRG'&&s.covered>4){issues.push('同一合同最多 4 人。');conflict=true;focus='家庭'}
    const max={'RP-070870':60,'PH-H20270':80,'SX-AHRG':60,'PH-H10000':55,'RL-cd03b10ba51294':60}[p.id];
    const older=s.members.filter(x=>(!s.who||s.who==='全家'||s.who===x.role)&&x.age>max);
    if(older.length&&s.application!=='续保'){
      issues.push(older.map(x=>x.role).join('、')+'超过常规首次投保年龄，需核对非首次或另行约定。');
      if(s.who&&s.application==='首次'&&p.id!=='RP-070870')conflict=true;
      focus='投保';
    }
    const key=p.facts.find(f=>f.label===focus)||p.facts[0];
    if(focus&&focus!==key.label)issues.push('该核对项未纳入摘要，请查正式条款。');
    cards.push({...p,key,issues,decision:conflict?'条件冲突':'待核实'});
  }
  if(compareStudy)notes.push('研究示例 · 家庭医疗险的续保约定\n三份普通住院医疗样本都不保证续保。两份长期医疗样本另有 20 年保证续保约定，仍需按约定缴费，并关注费率调整。下方按 PDF 页码逐一列出依据。');
  if(draft)notes.push('已提取保额和年保费。请先核对保单草稿，确认后才会计入预算。');
  if(income!=null)notes.push('年收入记录为 '+yuan(s.income)+'。还需单独确认每年的保费预算。');
  if(b.over)notes.push('旧单年费已超出预算 '+yuan(b.over)+'，先核实现金流，再考虑新增保障。');
  else if(free!=null&&!compareStudy)notes.push((s.scope==='new'?'新增预算无需再扣旧单。':'年度预算 '+yuan(annual)+'，减去保留旧单年费 '+yuan(s.old)+'。')+'每年可新增 '+yuan(b.available)+'。');
  else if(s.policies.length&&s.old==null)notes.push('有保单尚未填写年保费，暂时不能汇总续费支出。');
  if(s.goals.includes('其他'))notes.push('演示库未收录该险种的独立主条款，暂不能推荐。');
  if(!compareStudy&&cards.length){
    if(s.focus==='可选'&&s.goals.includes('意外'))notes.push('摔伤后的就医费用要看是否选了意外医疗。身故伤残保障不能直接当作医疗报销。');
    else if(s.focus==='免赔'&&s.goals.includes('医疗'))notes.push('同一家人投保，免赔额未必统一扣除。请按同一计划比较共享范围和年度限额。');
    else notes.push('本轮找到 '+cards.filter(x=>x.decision!=='条件冲突').length+' 份待核对的主条款。点开详情可查看保障条件与免责摘要。');
  }else if(!cards.length&&s.goals.length&&!s.goals.includes('其他'))notes.push('当前范围内没有相应的演示条款。你可以切换到全部三家公司。');
  if(!notes.length)notes.push('可以从家庭预算、已有保单或想补充的保障开始。演示页支持住院医疗、长期医疗、意外、家财和家庭责任。');
  let question='你想优先为哪位家人解决什么风险？',suggestions=['比较住院医疗','家庭意外险','家庭财产险','家庭责任险'];
  if(cards.length){
    question=!s.covered&&s.goals.includes('意外')?'有几位家人实际一起投保？':s.budget==null?'愿意补充每年保费预算吗？也可以先看各项限制。':s.scope==='total'&&s.old==null?'请确认旧单年费，或在已有保单中逐份填写。':'还想比较哪些条款，或者调整家庭预算？';
    suggestions=s.goals.some(g=>g.includes('医疗'))?['比较免赔额','比较等待期','比较续保条件','比较免责']:['比较保障范围','比较免责','三家公司都看'];
  }
  return {state:s,budget:b,engine:'demo',reply:notes.join('\n'),notice:'',question,suggestions,cards,draft,asOf:new Date().toLocaleDateString('zh-CN'),checks:'演示仅依据选读摘要，不含实时核保、报价或在线搜索。'};
}
