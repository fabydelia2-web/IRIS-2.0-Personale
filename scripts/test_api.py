from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import threading, tempfile, subprocess, os, json, time, sys, secrets, urllib.request,contextlib
from pathlib import Path
root=Path(__file__).resolve().parents[1]
seen=[]
class Local(BaseHTTPRequestHandler):
 def log_message(self,*a):pass
 def reply(self,payload,status=200):
  j=json.dumps(payload).encode()
  self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(j)));self.end_headers();self.wfile.write(j)
 def do_GET(self):
  self.reply({'object':'list','data':[{'id':'iris-prova','object':'model','execution_status':'ready'},{'id':'nascosto','execution_status':'needsKey'}]})
 def do_POST(self):
  body=json.loads(self.rfile.read(int(self.headers['content-length'])))
  seen.append(body)
  text=body['messages'][-1]['content']
  if 'Limite prova' in text:return self.reply({'error':'quota'},429)
  if 'Attendi prova' in text:time.sleep(3)
  self.reply({'id':'chatcmpl-demo','object':'chat.completion','created':int(time.time()),'model':'iris-prova','choices':[{'index':0,'message':{'role':'assistant','content':'Risposta di prova ambra'},'finish_reason':'stop'}],'usage':{'prompt_tokens':14,'completion_tokens':5,'total_tokens':19}})
@contextlib.contextmanager
def laboratory(genuine):
 seen.clear()
 fixture=ThreadingHTTPServer(('127.0.0.1',0),Local)
 threading.Thread(target=fixture.serve_forever,daemon=True).start()
 server=None
 try:
  port=fixture.server_port
  key=secrets.token_urlsafe(34)
  if genuine:
   conf={'customProviders':[{'baseUrl':f'http://127.0.0.1:{port}/v1','models':['iris-prova'],'label':'Fornitore simulato'}]}
   server=subprocess.Popen(['node',str(root/'scripts/fixture-gateway.cjs')],cwd=root/'gateway/test-src/freellmapi-0.16.79',env={**os.environ,'FREEAPI_CONFIG_JSON':json.dumps(conf)},stdin=subprocess.PIPE,stdout=subprocess.PIPE)
   start=server.stdout.readline()
   if not start:raise RuntimeError('Gateway non avviato')
   params=json.loads(start)
   port=params['port'];key=params['key']
  yield str(port),key
 finally:
  if server:
   server.stdin.close()
   try:server.wait(timeout=6)
   except:server.terminate()
  fixture.shutdown();fixture.server_close()
if __name__=='__main__':
 with laboratory(True) as (port,key):
  url='http://127.0.0.1:'+port+'/v1'
  def fetch(path,data=None):
   req=urllib.request.Request(url+path,headers={'Authorization':'Bearer '+key,'Content-Type':'application/json'},data=json.dumps(data).encode() if data else None)
   return json.load(urllib.request.urlopen(req,timeout=10))
  models=fetch('/models?available=true')
  print('Modelli utilizzabili nel profilo temporaneo',len(models['data']),[m['id'] for m in models['data'] if 'iris-prova' in m['id']])
  result=fetch('/chat/completions',{'model':'iris-prova','stream':False,'messages':[{'role':'user','content':'Esempio'}]})
  print('Gateway GitHub',result['choices'][0]['message']['content'])
