"""Minimal anonymous session record and conservative Chinese-language extraction."""
import re
import unicodedata
from decimal import Decimal, InvalidOperation

from .catalog import COMPANIES

GOALS = ("医疗","长期医疗","意外","家财","责任","重疾","寿险","养老")
FOCI = ("保障","免赔","续保","等待期","投保","免责","家庭","可选","费率","标的")
SPECIAL = {
    "盗抢":"盗抢|偷盗|被偷|入室盗窃", "管道":"管道|水管|水渍|爆管", "问诊":"线上问诊|互联网问诊|在线问诊",
    "交通":"交通意外|交通工具|乘客意外|交通出行", "光伏":"光伏", "宠物":"宠物|狗咬|猫咬",
    "雇佣":"雇佣|保姆|家政", "燃气":"燃气|煤气", "承租":"承租|租房|租客",
    "门急诊":"门急诊|门诊险", "高端":"高端医疗", "装修":"装修损失|装修险", "家用电器":"家用电器|家电险",
}
ALIASES = {
    "本人":"本人|自己|我本人|我(?!们|家|爸|妈|的?爱人|的?孩子|的?老婆|的?老公|的?配偶|的?儿子|的?女儿)",
    "配偶":"配偶|媳妇|妻子|丈夫|爱人|老公|老婆|先生|太太|另一半|我爱人",
    "大宝":"大宝|老大", "二宝":"二宝|老二", "儿子":"儿子|男孩", "女儿":"女儿|女孩|闺女",
    "孩子":"孩子|宝宝|小孩|小宝|小朋友|子女", "父亲":"父亲|爸爸|我爸|老爸", "母亲":"母亲|妈妈|我妈|老妈",
}
NAMES = "|".join(ALIASES)
CNUM = dict(zip("一二三四五六七八九十两", [1,2,3,4,5,6,7,8,9,10,2]))
COUNT = r"([1-9]\d?|[一二三四五六七八九十两])"
NUMBER = r"(\d+(?:\.\d{1,2})?\s*(?:万元?|千元?|[wWkK]|元|块)?|[一二两三四五六七八九十百千万零]+元?)"
BRIDGE = r"(?:大约|约为|左右|在|不超过|上限|是|为|改到|调到|改为|调整为|降到|提高到|降至|改成|换成|变成|设为|改|有|只|就|大概|约|每年|每月|一年|一个月|年度|年交|年缴|年费|续费|保费|总共|合计|最多|新增|[:=￥¥，, ]){0,8}"
MONEY = ("income", "budget", "old")
FIELDS = ("region","occupation","social","who","query")
POLICY_FIELDS={"name":80,"insured":32,"company":50,"kind":20,"basis":16,"term":32}
STRUCT = {
    "scope":("","total","new"), "period":("","year","month"),"focus":("",*FOCI),
    "application":("","首次","续保"), "pending":("","budget","old","who","scope","goal","detail","count","location")
}


def amount(x):
    if x is None or isinstance(x,bool) or x=="":
        return None
    try:
        value=Decimal(str(x))
        if not value.is_finite() or not 0<=value<=1_000_000_000 or value.as_tuple().exponent < -2:
            return None
        return float(value)
    except (InvalidOperation,ValueError):
        return None


def integer(x, low=1, high=120):
    if isinstance(x, int) and not isinstance(x,bool) and low<=x<=high:
        return x
    if isinstance(x,str) and re.fullmatch(r"\d{1,3}",x) and low<=int(x)<=high:
        return int(x)
    return None


def policy_record(row):
    if not isinstance(row,dict):
        raise ValueError("保单明细必须逐份填写")
    record={}
    for k,size in POLICY_FIELDS.items():
        v=row.get(k,"")
        if not isinstance(v,str) or len(v)>size:
            raise ValueError("保单字段过长")
        record[k]=v.strip()
    for k in ("sumInsured","premium"):
        v=row.get(k)
        record[k]=amount(v)
        if v not in (None,"") and record[k] is None:
            raise ValueError("金额无效")
    return record


def reconcile_policies(s):
    # A row represents one retained contract. Never add the manual total a second time.
    rows=s["policies"]
    if rows:
        premiums=[r["premium"] for r in rows]
        s["old"]=None if None in premiums else float(sum(Decimal(str(v)) for v in premiums))
    return s


def normalize(data):
    if not isinstance(data,dict):
        data={}
    s={k:amount(data.get(k)) for k in MONEY}
    s.update({k:(data.get(k,"").strip()[:50] if isinstance(data.get(k),str) else "") for k in FIELDS})
    s.update({k:data.get(k) if data.get(k) in options else "" for k,options in STRUCT.items()})
    for k in ("household","covered"):
        s[k]=integer(data.get(k),1,50)
    for k,choices in (("goals",GOALS),("companies",COMPANIES)):
        items=data.get(k)
        s[k]=list(dict.fromkeys(v for v in items if v in choices)) if isinstance(items,list) else []
    members={}
    if isinstance(data.get("members"),list):
        for p in data["members"][:12]:
            if isinstance(p,dict) and isinstance(p.get("role"),str) and re.fullmatch(r"[\u4e00-\u9fffA-Za-z0-9]{1,8}",p["role"]):
                members[p["role"]]=integer(p.get("age"),0)
    s["members"]=[dict(role=r,age=a) for r,a in members.items()]
    rows=data.get("policies",[])
    if not isinstance(rows,list) or len(rows)>50:
        raise ValueError("无效保单列表")
    s["policies"]=[policy_record(row) for row in rows]
    return reconcile_policies(s)


def parse_number(v):
    v=v.strip().lower().replace("元","").replace("块","").replace(" ","")
    if not v:return None
    if v[0].isdigit():
        factor={"万":10000,"千":1000,"w":10000,"k":1000}.get(v[-1],1)
        return amount(Decimal(v[:-1] if factor>1 else v)*factor)
    value=part=unit=0
    for ch in v:
        if ch=="万":
            value+=(part+unit or 1)*10000
            part=unit=0
        elif ch in "十百千":
            part+=(unit or 1)*{"十":10,"百":100,"千":1000}[ch]
            unit=0
        else:
            unit=CNUM.get(ch,0)
    return amount(value+part+unit)


def extract_money(s,t):
    t=re.sub(r"(?<=\d),(?=\d{3}(?!\d))","",t)
    t=re.sub(r"预算[(]含旧(?:保)?单[)]","含旧单的总预算",t)
    labels={
        "income":r"家庭年收入|年收入|年薪|年入|年收|收入一年|年挣|年赚|月薪|月收入|月入|一年收入|全年收入|收入",
        "budget":r"(?:全年|年度|每年|一年|每月|每个月|月度|每年新增|新增|全家|家庭|总|年|月)?(?:保费预算|保险预算|预算|保费上限)|(?:每年|一年|每月|一个月)(?:愿意|可以|最多|想|能|拿出|可)?(?:拿出|花|出|付|投入|留出)|新增保费|新增额度|总保费|(?:每年|一年|每月)?新增(?=[\d一二三四五六七八九十])",
        "old":r"原有保单|老保单|旧保单|原保单|已有保单|原来保单|旧单|续保费|续费|已交保费|原有保费|现有保费",
    }
    seen=set()
    for key,pattern in labels.items():
        for m in re.finditer("("+pattern+")"+BRIDGE+NUMBER+r"(?![\d岁口人年月])",t):
            # Never treat a sum insured or a range as a confirmed spend limit.
            if re.match(r"[-~至到]\d|[.]\d|[万千]?[元块]?[保赔]额",t[m.end():]) or re.search(r"保额|赔付",m.group()):
                continue
            num=parse_number(m.group(2))
            if num is None:
                continue
            seen.add(key)
            context=re.split("[,。;]",t[max(0,m.start()-5):m.start()])[-1]+m.group()
            monthly=bool(re.search(r"每个?月|一个月|月薪|月入|月收入|月度|月预算|月交|月缴|每月预算",context))
            if key=="budget":
                s["period"]="month" if monthly else ("year" if re.search(r"年|12个月",context+t[m.end():m.end()+2]) else s["period"])
            s[key]=amount(Decimal(str(num))*(12 if monthly and key!="budget" else 1))
    if "old" not in seen and (m:=re.search(r"(?:含|其中|有|包含|包括)"+NUMBER+r"(?:是|的)?(?:旧单|旧保单|续费)",t)):
        s["old"]=parse_number(m[1])
        seen.add("old")
    if not seen and s["pending"] in ("budget","old") and (m:=re.fullmatch(r"(每月|一年|每年|年|月)?"+NUMBER+r"(一年|每年|每月|/年|/月|左右)?[。!！]?",t)):
        key=s["pending"]
        num=parse_number(m.group(2))
        monthly="月" in t
        if num is not None:
            s[key]=num*12 if monthly and key=="old" else num
            if key=="budget":
                s["period"]="month" if monthly else ("year" if "年" in t else "")
    if re.search(r"(?:不含|不包括|不算|不包含|扣除).*?(?:旧|原有|续费)|(?:只算|纯|仅|是|属于|按)?新增(?:的)?(?:额度|保费|预算|部分|年费|的|[，,。！\d]|$)|额外预算|新单预算",t):
        s["scope"]="new"
    elif re.search(r"总预算|总保费|含(?:了|上)?(?:原有|现有|旧|续费|老保单)|包括旧|全部保费|年度总额|全家总额|^总额|(?:含|其中|包括)\d+元?(?:是|的)?旧",t):
        s["scope"]="total"
    if re.search(r"(?:没有|没买过|无|没|暂无|没有买过)(?:商业保险|商业险|旧保单|旧单|其他保险|买过保险|保单)|只有(?:医保|社保)|旧单为零",t) or s["pending"]=="old" and t in ("无","没有","0"):
        s["old"]=0
    elif re.search(r"旧(?:保)?单.*(?:不清楚|未知|不知道|待确认)",t):
        s["old"]=None
    if s["budget"] is not None and not ({"income","old"} & seen):
        if re.search(r"^按年|年度|每年|一年|年预算|全年",t):
            s["period"]="year"
        elif re.search(r"按月|每月|月预算",t):
            s["period"]="month"


def number_word(s):
    return CNUM.get(s) or int(s)


def extract_people(s,t):
    people={p["role"]:p["age"] for p in s["members"]}
    if m:=re.search(r"(?:一家|全家|家里有?|家庭共?|我们家|我家|家有|我们)"+COUNT+r"(?:口|人|个成员)|"+COUNT+r"口之家",t):
        s["household"]=number_word(m[1] or m[2])
    if m:=re.search(r"(?:夫妻俩?|两口子)(?:加|和|带|有)"+COUNT+"个?(?:孩子|小孩|宝宝)",t):
        s["household"]=2+number_word(m[1])
    if m:=re.search(r"(?:我们家有|家里共)"+COUNT+"人",t):
        s["household"]=number_word(m[1])
    if m:=re.search(r"(?:参保|投保|被保|被保险人|要保|一起保|只保)(?:人数|一共|共|为|有|是)?"+COUNT+r"(?:人|位|个|名|$)(?![岁\d])|"+COUNT+r"(?:人|口|位)(?:都|一起|同时|全部|共同)?(?:投保|买|参保|要保|都保)",t):
        s["covered"]=number_word(m[1] or m[2])
        if s["who"] and not re.search(r"全家|一家", t):
            s["who"]=""
    if s["pending"]=="count" and (m:=re.fullmatch(COUNT+"(?:人|位|个)?",t)):
        s["covered"]=number_word(m[1])
    found=[]
    t=re.sub(r"([一二两三四五六七八九十百]+)(?=岁)",lambda m:str(int(parse_number(m[1]))),t)
    if m:=re.match(r"^(\d{1,2})岁(?:,|$)",t):
        people[s["who"] if s["who"] in ALIASES else "本人"]=int(m[1])
    for role,aliases in ALIASES.items():
        for m in re.finditer(r"(?:"+aliases+r")(?:年龄|今年|现在|已经|是|有|刚满|刚|快|改为|其实|才|:|,|，)?(\d{1,3})(?:周?岁|(?=[,，。;；、]|$))",t):
            age=integer(m[1],0)
            if age is not None:
                people[role]=age
                found.append(role)
        for m in re.finditer(r"(\d{1,3})周?岁(?:的)?(?:"+aliases+")",t):
            if integer(m[1],0) is not None:
                people[role]=int(m[1])
                found.append(role)
    if not found and (m:=re.fullmatch(r"(\d{1,3})周?岁",t)):
        who=s["who"] if s["who"] in ALIASES else ("本人" if not people else "")
        if who and integer(m[1],0) is not None:
            people[who]=int(m[1])
    if m:=re.search(r"(?:夫妻|夫妇|两口子|我们俩|我和(?:爱人|妻子|老公|老婆|配偶))(?:分别|俩|都|是|今年)?(\d{1,2})(?:周?岁)?(?:和|、|,|及|跟)(\d{1,2})岁?",t):
        people.update({"本人":int(m[1]),"配偶":int(m[2])})
    if m:=re.search(r"父母(?:分别|是|今年)?(\d{1,2})岁?(?:和|、|,|及|跟)(\d{1,2})岁?",t):
        people.update({"父母甲":int(m[1]),"父母乙":int(m[2])})
    if m:=re.search(r"(?:夫妻俩?|夫妇|我们俩)(?:都|都是|同为)(\d{1,2})岁",t):
        people.update({"本人":int(m[1]),"配偶":int(m[1])})
    if m:=re.search(r"(?:两个孩子|两个小孩|两娃),?(?:分别|分别是|一个)?(\d{1,2})岁?(?:,|和|、)?(?:另?一个)?(\d{1,2})岁",t):
        people.update({"大宝":max(int(m[1]),int(m[2])),"二宝":min(int(m[1]),int(m[2]))})
    target=re.sub(r"(\d{1,3})周?岁的?", "", t)
    target=re.sub(r"我(?=父亲|母亲)","",target)
    group=re.search(r"(?:给|为|帮|只保)([\u4e00-\u9fff、]{1,26}?)(?:投保|买|办理|选|看|配置|保个|上保险|,|$)",target)
    listed=[]
    if group and re.search(r"和|跟|以及|还有|、",group[1]):
        for part in re.split(r"和|跟|以及|还有|、",group[1]):
            role=next((r for r,a in ALIASES.items() if re.fullmatch(a,part)),None)
            if role:listed.append(role)
    if re.search(r"(?:给|保|为|帮|只看|只给|就保|只考虑|仅)(?:我们)?(?:全家|一家)|(?:全家|一家人|全部|全员)(?:人都|都|一起|同时)?(?:投保|保|买|参保|办理|需要)|^全家$|全家都要",t):
        s["who"]="全家"
        s["covered"]=s["household"] or s["covered"]
    elif re.search(r"(?:只|先|就|仅)?(?:给|为|替|保|只看)(?:我)?父母|^父母$",t):
        s.update(who="父母",covered=2)
    elif len(listed)>1:
        s.update(who="、".join(listed),covered=len(listed))
        for role in listed:people.setdefault(role,None)
    elif not group or not re.search(r"和|跟|以及|还有|、",group[1]):
        for role,aliases in ALIASES.items():
            if re.search(r"(?:给|为|保|帮|仅看|只看|只买|就买|只考虑)(?:我家|我的)?(?:"+aliases+r")(?!们|全家|一家|父母|母亲|父亲)|^(?:"+aliases+r")$|我一个人|只保我$",target):
                s.update(who=role,covered=1)
                people.setdefault(role,None)
                break
    if s["pending"]=="who" and not s["who"] and found:
        listed=list(dict.fromkeys(found))
        if not s["covered"] or len(listed)==s["covered"]:
            s.update(who="、".join(listed),covered=len(listed))
    if s["who"]=="全家" and s["household"]:
        s["covered"]=s["household"]
    s["members"]=[dict(role=k,age=v) for k,v in people.items()]


def get_goals(t):
    plain=re.sub(r"(?:已经|已有|有了|买过|买了|不想要|不要|不考虑|不需要|不看|排除|不买|暂不|不保)(?:了)?(?:商业)?(?:医疗险?|重疾险?|意外险?|寿险|家财险?)","",t)
    plain=re.sub("意外医疗|意外住院|意外险?(?:要|能|可以)?报销医疗费","意外",plain)
    pats = {
        "长期医疗":r"长期医疗|保证续保(?:的|型|版)?(?:住院|百万)?医疗|能保证续保的|要保证续保|想保证续保|必须保证续保",
        "医疗":r"医疗|住院|看病|医药费|医保外|就医|生病|百万医保",
        "重疾":r"重疾险?|重大疾病险|大病给付", "意外":r"意外|摔伤|骨折|磕碰|伤残",
        "家财":r"家财|家庭财产|房屋|房子|火灾|住宅|水管|房产险|房险|家里的财产",
        "责任":r"第三者|责任险|家庭责任|赔给别人|砸伤别人|邻居|他人损失",
        "寿险":r"(?:定期|定额|终身)?寿险|定寿|身故保障|收入中断", "养老":"养老险|养老保险|养老金|退休保障",
    }
    found=sorted([(m.start(),kind) for kind,pat in pats.items() if (m:=re.search(pat,plain))])
    goals=[k for _,k in found]
    if "长期医疗" in goals and "医疗" in goals:
        goals.remove("医疗")
    return goals


def parse(data,message):
    s=normalize(data)
    t=re.sub(r"\s+","",unicodedata.normalize("NFKC",message))
    extract_money(s,t)
    extract_people(s,t)
    if m:=re.search(r"(?:投保地(?:区|点)?(?:在|为|是)?|所在地(?:在|为|是)?|地区(?:为|是|在)?|^在|住在|家在|我们在|我在)([\u4e00-\u9fff]{2,9}?)(?:投保|居住|上班|工作|买|生活|[,。;、]|$)",t):
        if not re.search("医疗|意外|家财|收入|预算|买保险|工作单位|上班",m[1]):
            s["region"]=m[1]
    elif m:=re.search(r"(?:^|,|在)(北京|上海|广州|深圳|天津|重庆|成都|杭州|武汉|长沙|南京|苏州|济南|青岛|西安|合肥|福州|厦门|郑州|西宁|东莞|沈阳|宁波|昆明|南宁|贵阳|石家庄|哈尔滨|大连|无锡|南昌)(?:市)?(?:,|$|人|[。])",t):
        s["region"]=m[1]
    if re.search("无医保|没有医保|无社保|没有社保|没医保|没社保",t):
        s["social"]="提到无医保，需逐人核对"
    elif re.search("有医保|有社保|职工医保|居民医保|新农合|都有基本医保|社保齐全",t):
        s["social"]="全员有医保" if re.search("(?:都|全员|全家)(?:都有|有)(?:基本)?(?:医保|社保)",t) else "有医保，需逐人核对"
    if m:=re.search(r"办公室职员|白领|上班族|教师|老师|工程师|程序员|医生|护士|司机|工人|自由职业|文员|职员|公务员|外卖员|高空作业|学生|退休人员",t):
        s["occupation"]=m[0]+"（类别待核）"
    if re.search("首次|初次|第一次|新投保|首投",t):
        s["application"]="首次"
    elif re.search("我是续保|这次续保|办理续保|续保投保|续保申请",t):
        s["application"]="续保"
    companies=[c for c,w in zip(COMPANIES,("人保","平安","阳光")) if w in t]
    if re.search("三家|全部公司|所有公司|不限公司|不限定公司|不限保险公司",t):
        s["companies"]=[]
    elif companies:
        s["companies"]=[c for c in COMPANIES if c not in companies] if re.search(r"不看|不要|排除|不考虑",t) else companies
    goals=get_goals(t)
    if goals:
        if re.search("再加|还要|也想|也要|再看看|还想",t):
            goals=list(dict.fromkeys(goals+s["goals"]))
        if goals[0] not in s["goals"]:
            s["focus"]=""
        s.update(goals=goals,query="")
    for word,pattern in SPECIAL.items():
        if re.search(pattern,t):
            s["query"]=word
            break
    if re.search("不要限定|取消关键词|普通保障|常规保障",t):
        s["query"]=""
    if m:=re.search(r"(?:搜一下|搜条款|搜索|检索|查找)(?:一下|条款)?[「《“]?([^，,。？！?」》”]{1,35})",t):
        s["query"]=m[1]
    for label,pat in (("免赔","免赔|起付线"),("等待期","等待期|观察期"),("免责","免责|不赔|除外|拒赔|不能赔"),("续保","续保条件|保证续保|能续|停售|续保吗|比较续保|比续保"),("投保","年龄限制|投保年龄|谁能投|几岁能买|老人能买"),("家庭","人数限制|家庭保单|一起投保|共享保额|投保人数要求"),("可选","可选责任|意外医疗"),("费率","调费|涨价|费率调整"),("保障","保什么|赔什么|保障范围|比较保障|保哪些")):
        if re.search(pat,t):
            s["focus"]=label
            break
    if "意外" in s["goals"] and re.search("报销|意外医疗|门诊费|医药费",t):
        s["focus"]="可选"
    if s["focus"]=="家庭" and re.search("一起投保",t) and not re.search("要求|限制|可以|能否|怎么",t):
        s["focus"]=""
    return normalize(s)


def budget(s):
    cost=s["budget"]
    total=None if cost is None or not s["period"] else round(cost*(12 if s["period"]=="month" else 1),2)
    old=s["old"]
    scope=s["scope"]
    available=over=None
    if total is not None and (scope=="new" or old==0 or (scope=="total" and old is not None)):
        free=Decimal(str(total))-(Decimal(str(old)) if scope=="total" else Decimal(0))
        available=float(max(free,0))
        over=float(max(-free,0))
    return dict(annual=total,available=available,over=over,old=old,scope=scope,
                missingPremiums=sum(p["premium"] is None for p in s.get("policies",[])))


def policy_draft(message):
    """Suggest a single named policy for confirmation. A quote is not an existing contract."""
    t=re.sub(r"\s+","",unicodedata.normalize("NFKC",message))
    if not re.search(r"已有|现有|买了|有一[份张]|已购|买过|旧保单|录入|新增保单|帮我记",t):
        return None
    if re.search(r"没有|没买|打算|假设|例如|如果|想买|准备买|报价|推荐",t):
        return None
    limits=re.findall(r"(?:保额|保险金额|报销上限)(?:是|为|约|:)?"+NUMBER,t)
    fees=re.findall(r"(?:年保费|每年交|年缴保费|年交保费|年交|年缴|年费)(?:是|为|约|:)?"+NUMBER,t)
    if len(limits)>1 or len(fees)>1 or not (limits or fees):
        return None
    kinds=re.findall(r"重大疾病险|重疾险?|百万医疗险?|医疗险?|寿险|意外险?|家财险|责任险|年金险|养老险",t)
    if len(kinds)>1:return None
    name=re.search("《([^》]{1,80})》",t)
    role=next((r for r,a in ALIASES.items() if r!="本人" and re.search(a,t)),"")
    if not role and re.search("本人|我自己|给我买|我有一份|我买了",t):role="本人"
    company=next((c for c in COMPANIES if any(w in c and w in t for w in ("人保","平安","阳光"))),"")
    return policy_record(dict(name=name[1] if name else (kinds[0] if kinds else ""),insured=role,
        kind=kinds[0] if kinds else "",company=company,sumInsured=parse_number(limits[0]) if limits else None,
        premium=parse_number(fees[0]) if fees else None))
