"""Offline checks. No OpenAI credentials required."""
import json
import unittest
from unittest.mock import patch
from broker import conversation, model
from broker.agent import respond
from broker.catalog import Catalog
from broker.skills import SkillLibrary


def answer(text,annotations=None):
    return {"type":"message","role":"assistant","content":[{"type":"output_text","text":text,"annotations":annotations or []}]}


def call(tool,**args):
    return {"type":"function_call","call_id":"call_"+tool,"name":tool,"arguments":json.dumps(args)}


class DemoTests(unittest.TestCase):
    def setUp(self):
        self.db=Catalog()
        self.skills=SkillLibrary()
        self.client=model.Client("dummy-test-credential","test-model")
        self.profile={"income":312244,"scope":"total","period":"year","budget":12000,"old":9000,
                      "policies":[{"name":"示例合同甲","insured":"本人","sumInsured":500000,"premium":2200},
                                  {"name":"示例合同乙","insured":"孩子","sumInsured":100000,"premium":800}]}

    def test_portable_catalog(self):
        self.assertEqual(self.db.stats()["count"],14)
        self.assertEqual(len(self.skills.list()),6)
        for product in self.db.items.values():
            self.assertTrue(product["facts"])
            self.assertNotIn("pdf_path",product)
            self.assertTrue(all(f["page"]<=product["pdf_pages"] for f in product["facts"]))

    def test_money(self):
        r=respond(self.db,self.profile,"全家买住院医疗")
        self.assertEqual(len(r["cards"]),3)
        self.assertEqual(r["budget"]["old"],3000)
        self.assertEqual(r["budget"]["available"],9000)
        r=respond(self.db,self.profile,"改为每年新增预算8000")
        self.assertEqual(r["budget"]["available"],8000)
        self.profile["policies"][1]["premium"]=None
        self.assertIsNone(respond(self.db,self.profile)["budget"]["available"])

    def test_agent_tools_and_memory(self):
        responses=[
            [call("read_skill",name="insurance-product-analysis")],
            [call("search_terms",query="住院家庭",company="中国人保",kind="医疗",text=False)],
            [call("read_terms",id="RP-070870",page=5,keyword="")],
            [answer("测试回复【T1】")]
        ]
        with patch.object(model,"post",side_effect=[{"output":x} for x in responses]) as http:
            r=conversation.run(self.db,self.skills,self.client,dict(state=self.profile,message="这个呢？",
                 history=[{"user":"之前的问题","assistant":"之前的回答"}],share=True))
            self.assertEqual(r["reply"],"测试回复【T1】")
            self.assertEqual(r["sources"][0]["page"],5)
            self.assertEqual(r["skills"],["条款对比"])
            body=http.call_args.args[1]
            self.assertFalse(body["store"])
            request=json.dumps(body,ensure_ascii=False)
            evidence=self.db.pages["RP-070870"][5].strip()
            self.assertIn("免赔",evidence)
            for key in ("之前的问题","之前的回答","示例合同甲","500000","9000",evidence,"function_call_output"):
                self.assertIn(key,request)

    def test_profile_private_by_default(self):
        with patch.object(model,"post",return_value={"output":[answer("自由回答")]}) as http:
            r=conversation.run(self.db,self.skills,self.client,dict(message="解释实验组和对照组",state=self.profile))
            self.assertEqual(r["reply"],"自由回答")
            self.assertNotIn("312244",json.dumps(http.call_args.args[1]))
            self.assertFalse(r["cards"])

    def test_public_research(self):
        ann={"type":"url_citation","url":"https://example.org/fiction","title":"示例来源"}
        web={"output":[{"type":"web_search_call","status":"completed"},answer("引用",[ann])]}
        with patch.object(model,"post",side_effect=[web,{"output":[answer("研究结果【W1】")]}]) as http:
            r=conversation.run(self.db,self.skills,self.client,dict(state=self.profile,share=True,research=True,message="查找公开报告"))
            self.assertEqual(r["sources"][0]["url"],ann["url"])
            self.assertEqual(http.call_args_list[0].args[1]["tools"][0]["type"],"web_search")
            self.assertNotIn("312244",str(http.call_args_list))
        with patch.object(model,"post",return_value={"output":[answer("无来源")]}):
            with self.assertRaises(model.AIError):
                conversation.run(self.db,self.skills,self.client,dict(research=True,message="查找公开报告"))

    def test_connection_fails_closed(self):
        connections=model.Connections()
        with patch.object(model,"post",side_effect=OSError()):
            with self.assertRaises(model.AIError):
                connections.create(self.client)
            self.assertFalse(connections.cache)
        with patch.object(model,"post",return_value={"output":[answer("OK")]}):
            key=connections.create(self.client)
            self.assertIs(connections.get(key),self.client)
            connections.remove(key)
            with self.assertRaises(model.AIError):
                connections.get(key)
