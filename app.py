"""家庭保险经纪人 Agent • 本地应用入口（Python 3.10+）。"""
import argparse
import json
import mimetypes
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs
import webbrowser

from broker import model, conversation
from broker.skills import SkillLibrary
from broker.catalog import Catalog
from broker.agent import respond

STATIC=Path(__file__).resolve().parent/"docs"
FILES={"/":"index.html","/index.html":"index.html","/products.js":"products.js","/demo.js":"demo.js","/app.js":"app.js","/style.css":"style.css","/family.svg":"family.svg","/logo.svg":"logo.svg"}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        # Keep conversation and search terms out of access logs.
        pass

    def send(self,data,typ="application/json; charset=utf-8",code=200):
        if not isinstance(data,bytes):
            data=json.dumps(data,ensure_ascii=False,allow_nan=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type",typ)
        self.send_header("Content-Length",str(len(data)))
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Referrer-Policy","no-referrer")
        self.send_header("X-Frame-Options","DENY")
        if not typ.startswith("application/pdf"):
            self.send_header("Content-Security-Policy","default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
        self.end_headers()
        self.wfile.write(data)

    def allowed(self):
        host=self.headers.get("Host","")
        origin=self.headers.get("Origin")
        port=self.server.server_port
        return host in (f"127.0.0.1:{port}",f"localhost:{port}") and (not origin or origin=="http://"+host)

    def do_GET(self):
        if not self.allowed():
            return self.send({"error":"仅允许本机访问"},code=403)
        url=urlparse(self.path)
        db=self.server.db
        if url.path in FILES:
            f=STATIC/FILES[url.path]
            blob=f.read_bytes()
            if f.name=="index.html":
                blob=blob.replace(b'data-runtime="static"',b'data-runtime="local"')
            return self.send(blob,"text/javascript; charset=utf-8" if f.suffix==".js" else mimetypes.guess_type(f.name)[0] or "application/octet-stream")
        if url.path=="/api/status":
            return self.send(db.stats() | {"cloud":model.configured(),"defaultModel":model.DEFAULT_MODEL,
                                           "skills":self.server.skills.list(),"version":2})
        return self.send({"error":"未找到该资源"},code=404)

    def ai_stream(self,payload,client):
        self.send_response(200)
        self.send_header("Content-Type","application/x-ndjson; charset=utf-8")
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Connection","close")
        self.end_headers()
        self.close_connection=True
        def write(**obj):
            self.wfile.write((json.dumps(obj,ensure_ascii=False,allow_nan=False)+"\n").encode())
            self.wfile.flush()
        try:
            response=conversation.run(self.server.db,self.server.skills,client,payload,
                                      lambda step:write(step=step))
            write(result=response)
        except model.AIError as exc:
            write(error=str(exc))
        except (ConnectionError,TimeoutError):
            return
        except Exception:
            # Never return provider payloads, authorization headers or private profile values.
            write(error="本次 AI 数据处理未完成。请缩短消息或检查家庭资料后重试。")

    def do_POST(self):
        if not self.allowed():
            return self.send({"error":"仅允许本机访问"},code=403)
        try:
            size=int(self.headers.get("Content-Length","0"))
            if not 0<size<=262144 or self.headers.get_content_type()!="application/json":
                raise ValueError
            payload=json.loads(self.rfile.read(size))
            if not isinstance(payload,dict):
                raise ValueError
            db=self.server.db
            def string(key,limit=80):
                val=payload.get(key,"")
                if not isinstance(val,str) or len(val)>limit:
                    raise ValueError
                return val.strip()
            token=self.headers.get("X-Agent-Session","")
            if self.path=="/api/connect":
                client=model.Client.from_input(string("key",512),string("model",100))
                new_token=self.server.connections.create(client)
                self.server.connections.remove(token)
                data={"token":new_token,"model":client.model}
            elif self.path=="/api/disconnect":
                self.server.connections.remove(token)
                data={"connected":False}
            elif self.path=="/api/chat":
                if payload.get("cloud") is True:
                    client=self.server.connections.get(token)
                    if payload.get("stream") is True:
                        return self.ai_stream(payload,client)
                    data=conversation.run(db,self.server.skills,client,payload)
                else:
                    data=respond(db,payload.get("state"),string("message",4000))
            elif self.path=="/api/search":
                data=db.search(string("q"),string("company"),string("kind"),string("clause"),
                               max(0,int(payload.get("offset",0))),12,payload.get("full") is True)
            elif self.path=="/api/product":
                data=db.detail(string("id"),string("q"))
            else:
                return self.send({"error":"未找到接口"},code=404)
            return self.send(data)
        except model.AIError as exc:
            return self.send({"error":str(exc)},code=422)
        except (ValueError, TypeError, KeyError, OverflowError, RecursionError):
            self.send({"error":"请检查输入内容或条款编号。"},code=400)


def serve(port=8765,db=None):
    catalog=db or Catalog()
    server=ThreadingHTTPServer(("127.0.0.1",port),Handler)
    server.db=catalog
    server.skills=SkillLibrary()
    server.connections=model.Connections()
    return server


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--port",type=int,default=int(os.getenv("INSURANCE_PORT","8765")))
    parser.add_argument("--open",action="store_true")
    args=parser.parse_args()
    catalog=Catalog()
    try:
        httpd=serve(args.port,catalog)
    except OSError:
        if not args.open:
            raise
        httpd=serve(0,catalog)
    url=f"http://127.0.0.1:{httpd.server_port}/"
    print(f"安家  ·  家庭保险经纪人     {url}\n已读取 {len(catalog.items)} 份条款选读摘要。关闭此窗口即可停止。",flush=True)
    for issue in catalog.flags:
        print(issue)
    if args.open:
        webbrowser.open(url)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
