"""The static preview and the local app share the same public, paraphrased examples."""
import json
from pathlib import Path
from collections import Counter

COMPANIES=("中国人保","中国平安","阳光保险")
DATA=json.loads((Path(__file__).resolve().parents[1]/"docs"/"products.js").read_text(encoding="utf-8").split("=",1)[1].strip().removesuffix(";"))


class Catalog:
    def __init__(self):
        self.items={r["id"]:r for r in DATA["products"]}
        self.checked={pid:{"kind":p["direction"],"facts":p["facts"]} for pid,p in self.items.items()}
        self.pages={}
        self.flags=[]
        for pid,item in self.items.items():
            pages=self.pages[pid]={}
            for f in item["facts"]:
                page=f["page"]
                pages[page]=pages.get(page,"")+"选读摘要 · "+f["label"]+"　"+f["note"]+"\n"

    def stats(self):
        return {"count":len(self.items),"main":len(self.items),"reviewed":len(self.items),
                "companies":Counter(p["company"] for p in self.items.values()),"pages":sum(p["pdf_pages"] for p in self.items.values()),
                "dates":sorted(set(p["as_of"] for p in self.items.values())),"flags":self.flags}

    def brief(self,pid):
        return {k:v for k,v in self.items[pid].items() if k!="facts"}

    def find(self,pid,word,limit=6):
        return [{"page":n,"quote":t} for n,t in self.pages[pid].items() if word and word in t][:limit]

    def detail(self,pid,keyword=""):
        return self.items[pid]|{"hits":self.find(pid,keyword,20)}

    def search(self,q="",company="",kind="",clause="",offset=0,limit=12,full=False):
        rows=[]
        for pid,item in self.items.items():
            if company and company!=item["company"] or kind and kind!=item["category"] or clause and clause!="主条款":
                continue
            text=" ".join(str(item.get(k) or "") for k in ("id","name","insurer","version","registration_no"))
            if q.lower() not in text.lower() and not (full and self.find(pid,q)):
                continue
            rows.append(self.brief(pid))
        return {"total":len(rows),"items":rows[offset:offset+limit]}
