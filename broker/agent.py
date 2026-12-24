"""Stateful dialogue implemented as a stateless turn function with client-held context."""
from datetime import date
import re

from .catalog import COMPANIES
from .intake import budget, normalize, parse, policy_draft

KIND_NAMES={"医疗":"住院医疗","长期医疗":"长期医疗","家财":"家庭财产","意外":"意外伤害","责任":"家庭责任",
            "重疾":"重疾给付","寿险":"寿险","养老":"养老"}
PERSPECTIVE={
    "医疗":"先对照住院能去哪家医院、免赔额怎么扣，再看续保。家庭合保也要逐人确认计划。",
    "长期医疗":"重点比较保证续保期间、首次投保年龄和家庭成单人数。保证续保期间内仍可能调费。",
    "意外":"先区分身故伤残给付和就医报销。如果主要担心摔伤后的门诊费，重点看意外医疗有没有选上。",
    "家财":"先区分房屋主体、装修和室内物品，再核对火灾、水损、盗抢等事故是否列明。",
    "责任":"重点核对谁的过失、发生地点和对第三者的赔偿责任。自家财物损失需另看家财保障。"
}
SPECIAL_GOALS={"问诊":"医疗","承租":"家财","盗抢":"家财","管道":"家财","交通":"意外","光伏":"家财","雇佣":"责任",
               "门急诊":"医疗","高端":"医疗","装修":"家财","家用电器":"家财"}
LIMITS={"RP-070870":(60,28),"PH-H20270":(80,28),"SX-AHRG":(60,30),"PH-H10000":(55,28),"RL-cd03b10ba51294":(60,28)}
CHECKS="待核对销售地区与渠道、投保规则、健康告知或标的条件、具体计划和正式报价。"


def cash(x):
    return "待确认" if x is None else f"{x:,.2f}".rstrip("0").rstrip(".")+" 元"


def money_line(s,b):
    if b["annual"] is None:
        if s["budget"] is not None:
            return f"已记下预算 {cash(s['budget'])}，还要确认按年还是按月。"
        return ""
    if b["over"]:
        return f"保留旧单每年 {cash(s['old'])}，已超总预算 {cash(b['over'])}。先保留原保障要求，暂停新增支出。"
    if b["available"] is None:
        suffix="还需确认旧单年费。" if s["scope"]=="total" else "还需确认是否包含旧单。"
        return f"年度预算 {cash(b['annual'])}，"+suffix
    if s["scope"]=="new":
        return f"每年可新增 {cash(b['available'])}，旧单不再重复扣减。"
    return f"年总预算 {cash(b['annual'])}，扣除旧单 {cash(s['old'])}，每年可新增 {cash(b['available'])}。"


def checks(pid,s):
    """Return cautions and documented conflicts, distinguishing household and covered counts."""
    problems,comments=[],[]
    n=s["covered"]
    if s["who"]=="全家" and n and len(s["members"])>n:
        comments.append("家庭人数与成员列表不一致，请先核对")
        n=None
    if pid=="CX-100000000036697":
        if n and n<3:
            problems.append(f"本次仅 {n} 人，签发须至少 3 人（第 1 页）")
        elif not n:
            comments.append("至少 3 名被保险人，先确认实际参保人数（第 1 页）")
    if pid=="SX-AHRG" and n and n>4:
        problems.append(f"{n} 人同一合同超出 4 人上限（第 3 页）")
    if pid in ("PH-H10000","RL-cd03b10ba51294"):
        threshold=3 if pid=="PH-H10000" else 2
        if n and n<threshold:
            comments.append(f"不足 {threshold} 人，无法按该家庭保单条文组单，个人投保另核")
        elif not n:
            comments.append(f"组成家庭保单须至少 {threshold} 人同时投保")
    if pid=="PP-TA025348" and s["who"] in ("孩子","儿子","女儿","大宝","二宝"):
        comments.append("须核对完全民事行为能力，不能默认未成年人符合")
    if pid in LIMITS and s["application"]!="续保":
        limit,days=LIMITS[pid]
        for p in s["members"]:
            role,age=p["role"],p["age"]
            if age is None:continue
            who=s["who"]
            targeted=who=="全家" or role in who.split("、") or (who=="父母" and role in ("父亲","母亲","父母甲","父母乙"))
            if who and not targeted:continue
            prefix=f"{role} {age} 岁" if targeted else f"若{role}（{age} 岁）参保"
            if age>limit:
                text=f"{prefix}，超过常规首次投保上限 {limit} 岁"
                if pid=="RP-070870":
                    comments.append(text+"，须核实有无另行约定")
                elif targeted and s["application"]=="首次":
                    problems.append(text)
                else:
                    comments.append(text+"，须核实是否满足非首次投保条件")
            elif not age:
                comments.append(f"{prefix}，须确认是否已出生满 {days} 日及其他婴儿条件")
            elif pid=="PH-H20270" and age>70:
                comments.append(f"{prefix}，若首次投保只核对计划四至六")
    return problems,comments


def make_card(db,pid,s,direction,search=False):
    item=db.detail(pid)
    facts=item["facts"]
    conflicts,cautions=checks(pid,s)
    focus=s["focus"] or ("家庭" if s["covered"] and direction=="意外" else "保障")
    if conflicts:
        focus="家庭" if "人" in conflicts[0] and "岁" not in conflicts[0] else "投保"
    elif cautions and pid in LIMITS and not s["focus"] and any("岁" in m for m in cautions):
        focus="投保"
    key=next((f for f in facts if f["label"]==focus),None)
    if not key and s["focus"] and not item["reviewed"]:
        matches=db.find(pid,{"免赔":"免赔","可选":"可选","免责":"责任免除","家庭":"家庭","投保":"投保年龄"}.get(focus,focus),1)
        if matches:
            key=dict(label=focus,note="",**matches[0])
        else:
            cautions.append(f"未定位到“{focus}”的直接依据，请核对完整条款")
    if not key and item["reviewed"] and s["focus"]:
        cautions.append("选读中尚未确认该项，需回查完整合同")
    key=key or next((f for f in facts if f["label"]=="保障"),facts[0])
    if not item["reviewed"]:
        cautions.append("目录检索命中，仅供查阅原文，适用条件尚未复核")
    decision="条件冲突" if conflicts else ("检索线索" if not item["reviewed"] else "待核实")
    return db.brief(pid) | dict(key=key,issues=conflicts+cautions,decision=decision,direction=direction,
              topicMatched=not s["focus"] or key["label"]==s["focus"], supplement=search)


def candidates(db,s):
    companies=s["companies"] or COMPANIES
    result,notes=[],[]
    if q:=s["query"]:
        if q in db.items:
            item=db.items[q]
            if item["company"] not in companies:
                return [],["所查版本不在当前公司范围内，请调整比较范围。"]
            if item["clause_type"]!="主条款":
                return [],[f"《{item['name']}》属于附加条款。需要先核对适用主险，不能单独推荐。可在条款库按 {q} 查看。"]
            return [make_card(db,q,s,item["category"],True)],["已定位到指定版本，请核对适用人群及销售地区。"]
        kind=SPECIAL_GOALS.get(q)
        if q in ("宠物","燃气") and s["goals"] and s["goals"][0] in ("责任","意外","家财"):
            kind=s["goals"][0]
        for company in companies:
            hits=db.search(q,company,kind or "","主条款",limit=500)["items"]
            hits=[x for x in hits if not x["place_in_title"] and not re.search("政府|团体|政策性|合作项目|渠道专属",x["name"])]
            if hits:
                row=hits[0]
                result.append(make_card(db,row["id"],s,row["category"],True))
        if not result:
            notes.append("没有找到标题符合的通用主条款。可在条款库开启正文搜索，核对是否有地域限制或需要配套主险。")
        else:
            notes.append("按名称检索“"+q+"”，每家公司最多展示一份主条款线索。只凭原文片段不能确定保障。")
        return result,notes
    for goal in s["goals"]:
        if goal in ("寿险","重疾"):
            notes.append(f"当前库未找到可单独对照的{KIND_NAMES[goal]}主条款。医疗费用报销不能替代定额给付或家庭收入保障。")
            continue
        if goal=="养老":
            notes.append("演示样本未包含养老保险，请核对其他资料。")
            continue
        seen=set()
        for pid,entry in db.checked.items():
            company=db.items[pid]["company"]
            if entry["kind"]==goal and company in companies:
                result.append(make_card(db,pid,s,goal))
                seen.add(company)
        missing=[x for x in companies if x not in seen]
        if missing:
            notes.append("、".join(missing)+"在当前选读范围内缺少可对照的"+KIND_NAMES[goal]+"主条款。")
    return result,notes


def guidance(s,cards):
    """Only prioritize when a documented difference answers the current question."""
    by_id={c["id"]:c for c in cards if c["decision"]=="待核实"}
    if s["query"] or not by_id:
        return ""
    def lead(pid,topic,reason):
        c=by_id[pid]
        c["priority"]=True
        return f"建议先查{c['company']}的《{c['title']}》第 {topic} 页。{reason}"
    focus=s["focus"]
    n=s["covered"]
    if focus=="可选" and "PP-TA052577" in by_id:
        return lead("PP-TA052577",2,"摔伤就医需单独选择意外医疗，并核对医院、费用范围、免赔额和赔付比例。单有身故伤残保障不能确认能报销。")
    if focus=="免赔" and "SX-AHRG" in by_id and n and 2<=n<=4:
        return lead("SX-AHRG",3,"如果希望多人合扣免赔额，这款明确共用年度基础免赔额，同时要留意全家的累计限额。")
    if focus=="续保" and set(by_id)<=set(("RP-070870","PH-H20270","SX-AHRG")):
        return "本轮这些住院医疗条款均不保证续保。如果这是必需条件，可继续查长期医疗。"
    if focus in ("","家庭","投保") and "PH-H20270" in by_id:
        if any(x["age"] is not None and 60<x["age"]<=80 and
               (s["who"]=="全家" or x["role"] in s["who"].split("、") or
                s["who"]=="父母" and x["role"].startswith(("父","母"))) for x in s["members"]) and s["application"]!="续保":
            return lead("PH-H20270",2,"家中有超过 60 岁的成员。首次投保要按计划核年龄，71 至 80 岁重点核对计划四至六。")
    if "长期医疗" in s["goals"] and n==2 and "RL-cd03b10ba51294" in by_id and not by_id["RL-cd03b10ba51294"]["issues"]:
        return lead("RL-cd03b10ba51294",16,"两名符合条件的家庭成员可以同时投保形成家庭保单，分开投保后不能合并。")
    if "责任" in s["goals"] and s["who"] in ("孩子","儿子","女儿","大宝","二宝") and focus in ("","家庭","投保"):
        if "RP-101100" in by_id and "CX-100000000024196" in by_id:
            return "先核对人保和阳光的第 1 页，两份条款都列有未成年子女。还要确认致损行为及依法应承担的赔偿责任。"
    return ""


def next_question(s):
    if not s["goals"] and not s["query"]:
        question="最想先解决哪类风险，是住院支出、意外受伤，还是房屋损失？"
        if not s["members"] and not s["who"]:
            question="这次想给谁投保，分别多大？"+question
        return "goal",question,["先比较医疗和意外","先看住院医疗","比较家庭意外险","想保家庭财产","看家庭责任险"]
    if s["query"]:
        return "detail","想继续看具体条款，还是调整筛选条件？",["比较免责","比较投保年龄","取消关键词"]
    if s["goals"] and s["goals"][0] in ("寿险","重疾","养老") and len(s["goals"])==1:
        return "detail","如果有该险种的正式条款，请交由经纪人补充核对。也可以先比较库里的其他保障。",["住院医疗","家庭意外险"]
    if ("意外" in s["goals"] or "长期医疗" in s["goals"]) and not s["covered"]:
        return "count","这次实际有几人一起投保？家庭人数和被保险人数可以不同。",["只给本人投保","2人一起投保","3人一起投保"]
    targets=[p for p in s["members"] if s["who"]=="全家" or p["role"] in s["who"].split("、") or
             (s["who"]=="父母" and p["role"].startswith(("父","母")))]
    if any(k in s["goals"] for k in ("医疗","长期医疗","意外")) and (not targets or len(targets)<(s["covered"] or 1) or any(p["age"] is None for p in targets)):
        if not s["who"]:
            return "who","哪些成员需要这份保障？请告诉我他们的年龄，方便逐人核对投保限制。",["全家一起投保","只给孩子投保","只给本人投保"]
        return "who",f"{s['who']}现在几岁？" if s["covered"]==1 else "投保成员分别几岁？可以直接说“本人 35 岁，配偶 33 岁，孩子 5 岁”。",[]
    if s["budget"] is None:
        return "budget","每年愿意拿出多少保费？请说明是全家总预算，还是只算新增的部分。",[]
    if not s["period"] or (not s["scope"] and s["old"]!=0):
        return "scope","这笔预算按年还是按月？包含旧保单续费吗？",["每年总预算，含旧单","每年只算新增","每月只算新增"]
    if s["scope"]=="total" and s["old"] is None:
        if s["policies"]:
            return "detail","有保单尚未填年保费，请在“已有保单”里补全。保额不计入支出。",["比较免责","看续保条件"]
        return "old","准备保留的旧保单，每年还需交多少？暂时不清楚可以先看条款。",["没有旧保单","比较免责"]
    if not s["region"]:
        return "location","准备在哪个城市投保？销售地区和渠道还需要核实。",["比较免责","看续保条件"]
    if "医疗" in s["goals"] or "长期医疗" in s["goals"]:
        if not s["social"]:
            return "detail","参保成员有基本医保吗？这会影响就医结算和适用报价。",["全家都有医保","比较免赔额","看续保条件"]
        return "detail","还想对照哪项限制？可打开原文，核实计划、医院范围和免责。",["比较免赔额","看续保条件","比较等待期","比较免责"]
    return "detail","可以继续看条款差异，或补充职业、已有保障和必须保留的责任。",["比较免责","比较保障范围","三家公司都看"]


def respond(db,data,message=""):
    previous=normalize(data)
    s=parse(previous,message) if message else previous.copy()
    draft=policy_draft(message) if message else None
    if draft:
        # Mentioning the insurer of an existing contract should not narrow recommendations.
        for k in ("companies","goals","query","old","scope","period","budget","who","covered"):
            s[k]=previous[k]
    # An exact code or distinctive product name beats category-level routing.
    if message and not draft:
        for pid,item in db.items.items():
            if pid.lower() in message.lower() or (len(item["title"])>=8 and item["title"] in message):
                s.update(query=pid,companies=[item["company"]])
                break
    notice=""
    b=budget(s)
    cards,notes=candidates(db,s)
    questions=next_question(s)
    if "医疗" in s["goals"] and s["focus"]=="续保":
        questions[2].insert(0,"看保证续保的长期医疗")
    s["pending"]=questions[0]
    lines=[]
    if draft:
        lines.append("我整理了一份保单草稿。确认被保险人、保额和年保费后再计入家庭资料。")
    if s["policies"] and (not message or re.search("旧单|保单|已有保障|保费",message)):
        count=len(s["policies"])
        lines.append(f"已记录 {count} 份保单，"+(f"其中 {b['missingPremiums']} 份年保费未填，总额待确认。" if b["missingPremiums"] else f"保留年保费合计 {cash(s['old'])}。各项保额按人和责任分别核对。"))
    if re.search("核保|结节|糖尿病|患有|病史|病历|癌症|带病|高血压|既往症|健康告知|能赔吗",message):
        lines.append("需要按具体产品的健康告知和核保意见确认。请勿在这里提交身份证、病历或检查单，也不要凭疾病名称判断能否承保或理赔。")
    if s["income"] is not None and (s["income"]!=previous["income"] or not cards):
        lines.append(f"年收入记为 {cash(s['income'])}。保费要结合必要支出、负债和旧单续费单独确定。")
    if b["annual"] is not None or s["budget"] is not None:
        if b!=budget(previous) or not message or b["over"] or re.search("多少|预算|保费|费用|年费|报价|便宜",message):
            lines.append(money_line(s,b))
    if cards:
        available=[x for x in cards if x["decision"]=="待核实"]
        if not s["query"] and available:
            goals="、".join(KIND_NAMES[g] for g in s["goals"] if g in PERSPECTIVE)
            person=s["who"] or "家庭"
            advice=guidance(s,cards)
            if advice:
                lines.append(advice)
            if s["focus"]:
                if not advice:
                    lines.append(f"下面按{person}的{goals}需求，逐款对照{s['focus']}条款。原资料页码供核对。")
            else:
                if not advice:
                    lines.append(f"按{person}的{goals}需求，建议先核对以下 {len(available)} 份主条款。")
                    lines.extend(PERSPECTIVE[g] for g in s["goals"] if g in PERSPECTIVE)
        elif not s["query"]:
            lines.append("当前条件与选读条款存在冲突，这一轮暂不推荐。")
        if any(c["decision"]=="条件冲突" for c in cards):
            notes.append("标为条件冲突的条款已从候选中排除，需调整条件或复核后再比较。")
        if not s["focus"] and "意外" in s["goals"] and "意外医疗" in message:
            notes.append("意外医疗要核实保单是否载明对应的可选责任。")
        if re.search("多少钱|价格|便宜|保费|报价|性价比|最划算|最优|最适合|排名",message) or b["available"]==0:
            notes.append("库中没有与当前成员和计划对应的正式报价，不能判定哪款更便宜、能否买到或是否在预算内。")
    elif not notes and not lines:
        lines.append("可以从家庭成员、收入或最想解决的风险聊起。我会依据三家公司的本地条款筛选。")
    if not cards and not s["goals"] and not s["query"] and s["budget"] is None:
        lines.append("如果已有每年可承受的保费上限，也可以一起告诉我。")
    if s["who"]=="全家" and s["household"] and len(s["members"])>s["household"]:
        notes.append("已列成员多于家庭人数，请在家庭资料中修正。")
    if b["available"]==0 and b["over"]==0:
        notes.append("当前没有新增额度，仅供核对条款。")
    return {"state":s,"budget":b,"reply":"\n".join(lines+notes),"question":questions[1],"suggestions":questions[2],
            "engine":"local","draft":draft,
            "cards":cards,"notice":notice,"asOf":date.today().isoformat(),"checks":CHECKS}
