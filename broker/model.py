"""OpenAI Responses API. Credentials live in the loopback server's memory only."""
from dataclasses import dataclass, field
import json
import os
import re
import secrets
import threading
import time
from http.client import HTTPException
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

URL = "https://api.openai.com/v1/responses"
DEFAULT_MODEL = os.getenv("OPENAI_MODEL") or "gpt-4.1-mini"
TTL = 2 * 60 * 60


class AIError(Exception):
    """Safe message intended for display to the local user."""


def configured():
    return bool(os.getenv("OPENAI_API_KEY","").strip())


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None


def post(key,body,timeout):
    request=Request(URL,data=json.dumps(body,ensure_ascii=False).encode("utf-8"),
                    headers={"Content-Type":"application/json","Authorization":"Bearer "+key})
    with build_opener(NoRedirect()).open(request,timeout=timeout) as res:
        return json.load(res)


def output_text(items):
    return "\n".join(
        c["text"] for x in items if x.get("type")=="message"
        for c in x.get("content",[]) if c.get("type")=="output_text" and isinstance(c.get("text"),str)
    ).strip()


@dataclass(frozen=True)
class Client:
    key:str=field(repr=False)
    model:str=DEFAULT_MODEL

    @classmethod
    def from_input(cls,key="",model=""):
        key=key.strip() or os.getenv("OPENAI_API_KEY","").strip()
        model=model.strip() or DEFAULT_MODEL
        if not key:
            raise AIError("尚未设置 API 密钥，请在连接窗口填写或在启动前配置 OPENAI_API_KEY。")
        if not re.fullmatch(r"[!-~]{10,512}",key):
            raise AIError("密钥格式有误，请检查是否包含多余空格或换行。")
        if not re.fullmatch(r"[A-Za-z0-9._:-]{1,100}",model):
            raise AIError("请填写有效的 OpenAI 模型名称。")
        return cls(key,model)

    def request(self, *, timeout=75, **kwargs):
        body={"model":self.model,"store":False,**kwargs}
        try:
            data=post(self.key,body,timeout)
        except HTTPError as ex:
            status=ex.code
            hints={
                400:"模型或参数不兼容，请确认模型支持 Responses API、函数调用和所选的研究工具。",
                401:"密钥无效或已撤销，请重新连接 OpenAI。",
                403:"访问被拒绝，请核对 API 项目权限和服务可用地区。",
                404:"当前项目找不到这个模型，请检查模型名称与权限。",
                408:"请求超时，请稍后重试。",429:"接口请求过于频繁或额度不足，请检查限额与账单。",
                500:"OpenAI 服务暂时异常，请稍后重试。",503:"OpenAI 服务当前繁忙，请稍后重试。"
            }
            raise AIError(f"OpenAI 返回 HTTP {status}。"+hints.get(status,"请核对模型权限和服务状态。")) from None
        except (TimeoutError,URLError,HTTPException,OSError):
            raise AIError("未能连接 api.openai.com，可能是网络、证书或响应超时。请检查网络后重试。") from None
        except (ValueError,TypeError):
            raise AIError("接口返回了无法解析的数据，请检查连接。") from None
        if not isinstance(data,dict) or not isinstance(data.get("output"),list):
            raise AIError("OpenAI 未返回有效的 Responses 数据。")
        if data.get("status") in ("failed","cancelled","incomplete"):
            raise AIError("这轮回答未完成，请缩小问题范围后重试。")
        for item in data["output"]:
            if item.get("type")=="message" and any(c.get("type")=="refusal" for c in item.get("content",[])):
                raise AIError("模型未回答这个请求，请换一个问法。")
        return data["output"]

    def test(self):
        items=self.request(input="仅回复 OK，测试对话连接。",timeout=25)
        if not output_text(items):
            raise AIError("接口可访问，但未收到模型的文本回答，请更换对话模型。")


class Connections:
    """Opaque per-page handle. An expired handle can never silently use a different key."""
    def __init__(self):
        self.lock=threading.Lock()
        self.cache={}

    def create(self,client):
        client.test()
        token=secrets.token_urlsafe(32)
        with self.lock:
            self.expire()
            self.cache[token]=(time.monotonic()+TTL,client)
        return token

    def expire(self):
        now=time.monotonic()
        self.cache={k:v for k,v in self.cache.items() if v[0]>now}

    def get(self,token):
        with self.lock:
            self.expire()
            if token not in self.cache:
                raise AIError("请先连接 OpenAI。已连接的会话在两小时无操作后需重新验证。")
            client=self.cache[token][1]
            self.cache[token]=(time.monotonic()+TTL,client)
            return client

    def remove(self,token):
        with self.lock:
            self.cache.pop(token,None)
