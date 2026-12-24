from pathlib import Path
import tempfile, subprocess, os, time, urllib.request, json,sys, socket, re
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
root=Path(__file__).resolve().parents[1]
os.chdir(root)
qa=root/'qa';qa.mkdir(exist_ok=True)
profile=tempfile.mkdtemp(prefix='iris-personale-test-')
s=socket.socket();s.bind(('127.0.0.1',0));port=s.getsockname()[1];s.close()
env={**os.environ,'IRIS_TEST_PROFILE':profile}
args=['node_modules/electron/dist/electron.exe','.',f'--remote-debugging-port={port}','--remote-debugging-address=127.0.0.1','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']
if '--packed' in sys.argv:args=['release/IRIS Personale '+json.loads((root/'package.json').read_text(encoding='utf8'))['version']+'/IRIS 2.0 Personale.exe','--prova-iris']+args[2:]
if '--live' in sys.argv:args+=['--collaudo-diretta']
if '--voice' in sys.argv:
 import wave,base64,io
 p=subprocess.run(['node','-e',"""const {speak}=require('./dist/speech-test.cjs'); Promise.all([speak('Hey Iris',0,'""" + ('it-IT' if '--italiano' in sys.argv else 'en-US') + """'),speak('che ore sono')]).then(x=>console.log(JSON.stringify(x)))"""],capture_output=True,check=True)
 recordings=[wave.open(io.BytesIO(base64.b64decode(v)),'rb') for v in json.loads(p.stdout)]
 with wave.open(str(qa/'fake.wav'),'wb') as f:
  f.setparams(recordings[0].getparams())
  for r in recordings:f.writeframes(bytes(r.getframerate()*3));f.writeframes(r.readframes(r.getnframes()))
  f.writeframes(bytes(recordings[0].getframerate()*9))
 args+=['--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+str(qa/'fake.wav')+'%noloop','--mute-audio']
if '--extra' in sys.argv and '--voice' not in sys.argv:
 args+=['--use-fake-device-for-media-stream','--mute-audio']
def approve_fixture(proc, message):
 # Only the four exact test operations in the isolated process started below.
 import ctypes as ct, threading
 from ctypes import wintypes as wt
 allowed={'Attivare il plugin demo?', 'Autorizzare plugin.demo.echo?',
          'Avviare i server MCP?', 'Autorizzare mcp.echo.echo?'}
 assert message in allowed
 title='IRIS · '+message
 u=ct.WinDLL('user32')
 window=ct.WINFUNCTYPE(wt.BOOL,wt.HWND,wt.LPARAM)
 u.GetWindowThreadProcessId.argtypes=[wt.HWND,ct.POINTER(wt.DWORD)]
 u.GetWindowTextW.argtypes=[wt.HWND,wt.LPWSTR,ct.c_int]
 u.GetClassNameW.argtypes=[wt.HWND,wt.LPWSTR,ct.c_int]
 u.PostMessageW.argtypes=[wt.HWND,wt.UINT,wt.WPARAM,wt.LPARAM]
 def named(hwnd,kind,name):
  c=ct.create_unicode_buffer(256)
  t=ct.create_unicode_buffer(512)
  pid=wt.DWORD()
  u.GetWindowThreadProcessId(hwnd,ct.byref(pid))
  u.GetClassNameW(hwnd,c,len(c))
  if pid.value!=proc.pid or c.value!=kind:return False
  if kind=='Button':
   u.SendMessageTimeoutW(wt.HWND(hwnd),0xD,len(t),ct.byref(t),2,300,None)
  else:u.GetWindowTextW(hwnd,t,len(t))
  return pid.value==proc.pid and c.value==kind and t.value.replace('&','')==name
 done=threading.Event()
 @window
 def child(hwnd,unused):
  if named(hwnd,'Button','Autorizza') and u.PostMessageW(hwnd,0xF5,0,0):
   done.set()
   return False
  return True
 @window
 def top(hwnd,unused):
  if named(hwnd,'#32770',title):u.EnumChildWindows(wt.HWND(hwnd),child,0)
  return not done.is_set()
 def wait_for_fixture():
  for _ in range(160):
   if done.wait(.1) or proc.poll() is not None:return
   u.EnumWindows(top,0)
 threading.Thread(target=wait_for_fixture,daemon=True).start()

def main():
 with sync_playwright() as pw:
  proc=subprocess.Popen(args,env=env,stdout=subprocess.DEVNULL,stderr=open(qa/'electron.log','w'))
  page=None
  try:
   url=f'http://127.0.0.1:{port}'
   for _ in range(90):
    if proc.poll()!=None:raise RuntimeError('exit '+str(proc.returncode))
    try:
     data=json.load(urllib.request.urlopen(url+'/json/list',timeout=1))
     if any('index.html' in t['url'] for t in data):break
    except:pass
    time.sleep(.2)
   browser=pw.chromium.connect_over_cdp(url,timeout=6000)
   page=next(t for t in browser.contexts[0].pages if 'index.html' in t.url)
   page.set_default_timeout(16000)
   page.on('console',lambda m:print('CONSOLE',m.type,m.text[:165]) if m.type in ('error','warning') else None)
   errors=[]
   page.on('pageerror',lambda e:(print('ERRORE UI',str(e)[:250],flush=True),errors.append(str(e)[:250])))
   page.reload()
   page.wait_for_selector('.composer')
   def snap(n):
    if '--fast' in sys.argv:return
    try:page.screenshot(path=str(qa/(n+'.png')),timeout=8000)
    except Exception:print('screenshot skipped',n)
   def button(s):page.get_by_role('button',name=s,exact=True).first.click()
   def do(text,expected=None,timeout=90000,confirm=False):
    before=page.locator('.msg.model .md').count()
    page.locator('.composer textarea').fill(text)
    page.locator('.composer textarea').press('Enter')
    if confirm:
     page.get_by_role('dialog').wait_for(timeout=timeout)
     button('Esegui')
     page.get_by_role('dialog').wait_for(state='hidden',timeout=timeout)
     if not expected:
      page.wait_for_function("n=>!document.querySelector('.msg.model .draft')&&document.querySelectorAll('.msg.model .md').length>n",arg=before,timeout=timeout)
    if expected:
     page.wait_for_function("([n,t])=>{const m=[...document.querySelectorAll('.msg.model .md')];return !document.querySelector('.msg.model .draft')&&m.length>n&&m[m.length-1].innerText.toLowerCase().includes(t.toLowerCase())}",arg=[before,expected],timeout=timeout)
    else:
     page.wait_for_function("n=>!document.querySelector('.msg.model .draft')&&(document.querySelectorAll('.msg.model .md').length>n||!!document.querySelector('[role=dialog]'))",arg=before,timeout=timeout)
    page.wait_for_timeout(250)
   def until(js,timeout=9600):
    for _ in range(timeout//60):
     if page.evaluate(js):return
     page.wait_for_timeout(60)
    raise AssertionError(js)
   def nav(n):page.locator('nav').get_by_role('button',name=n,exact=True).click()
   page.wait_for_timeout(1800)
   print('init',page.locator('body').inner_text()[:350],flush=True)
   snap('home')
   page.set_viewport_size({'width':1000,'height':685});page.wait_for_timeout(450);snap('small')
   page.set_viewport_size({'width':1380,'height':875});page.wait_for_timeout(550);snap('desktop')
   if '--devices' in sys.argv:
    nav('Impostazioni')
    until("document.querySelector('.micsettings select')?.options.length>1")
    print('IRIS mostra',page.locator('.micsettings option').all_text_contents())
    chosen=page.evaluate("window.iris.invoke('get-settings').then(x=>[x.micName,x.outputName,x.wake])")
    print('Primo avvio',chosen)
    assert not chosen[2]
    if any('G435' in x for x in page.locator('.micsettings option').all_text_contents()):assert 'G435' in chosen[0]
    if any('G435' in x for x in page.locator('select[aria-label="Uscita audio"] option').all_text_contents()):assert 'G435' in chosen[1]
    page.reload()
    page.wait_for_selector('.composer')
    assert page.evaluate("window.iris.invoke('get-settings').then(x=>[x.micName,x.outputName,x.wake])")==chosen
    nav('Impostazioni')
    until("document.querySelector('.micsettings select')?.options.length>1")
    print('Uscite',page.locator('select[aria-label="Uscita audio"] option').all_text_contents())
    snap('microfoni')
    print('Ingressi esposti a IRIS',page.evaluate("""async()=> (await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput').map(d=>({nome:d.label,selezionabile:!!d.deviceId}))"""))
    return
   if '--live' in sys.argv:
    nav('Agenti')
    button('Avvia diretta')
    until("document.querySelector('.livepreview')?.videoWidth>0")
    assert page.evaluate("()=>{window.liveTest=document.querySelector('.livepreview').srcObject.getVideoTracks()[0];return window.liveTest.readyState==='live'}")
    button('Ferma diretta')
    until("window.liveTest.readyState==='ended'")
    print('Diretta locale e arresto traccia OK',flush=True)
    nav('Memoria')
    button('Nuovo utente')
    page.get_by_label('Nome utente',exact=True).fill('Profilo prova')
    button('Salva modifica')
    page.get_by_role('button',name='Rinomina utente').wait_for()
    for city in ('Torino','Roma'):
     page.get_by_placeholder('Ad esempio, preferisco risposte brevi').fill('Abito a '+city)
     button('Ricorda')
     page.locator('.fact').filter(has_text=city).wait_for()
    assert page.locator('.fact').count()==1
    button('Mostra ricordi superati')
    page.locator('.fact').filter(has_text='Torino').wait_for()
    button('Torna ai ricordi attivi')
    page.get_by_label('Cerca ricordi').fill('residenza')
    page.wait_for_timeout(500)
    page.locator('.fact').filter(has_text='Roma').wait_for()
    with page.expect_download() as downloaded:button('Esporta memoria')
    data=json.loads(Path(downloaded.value.path()).read_text(encoding='utf-8'))
    assert [x['fact'] for x in data['items']]==['Abito a Roma']
    page.locator('input[type="file"][accept="application/json,.json"]').set_input_files(str(downloaded.value.path()))
    page.get_by_text('Importati 1 ricordi.',exact=True).first.wait_for()
    button('Elimina utente')
    button('Conferma')
    page.get_by_role('button',name='Rinomina utente').wait_for(state='hidden')
    print('CRUD utenti, memoria, contraddizioni, archivio, import/export OK',flush=True)
    nav('Estensioni')
    page.get_by_label('Parametri JSON').fill('{"query":"iris"}')
    button('Verifica senza eseguire')
    page.locator('pre').filter(has_text='ordinary').wait_for()
    assert not errors,errors
    print('Anteprima strumenti OK',flush=True)
    print('ALL PASSED',flush=True)
    return
   if '--ricerca' in sys.argv:
    from uuid import uuid4
    prefix='irisricerca'+uuid4().hex
    with tempfile.TemporaryDirectory(dir=qa,prefix=prefix) as tmp:
     found=Path(tmp)/(prefix+'.txt')
     found.write_text('IRIS',encoding='utf8')
     do('Cerca file '+prefix,found.name,125000)
     result=page.locator('.msg.model .md').last.inner_text()
     assert result.count(Path(tmp).name)>=2 and found.name in result,result
     assert not page.get_by_role('dialog').count() and not errors
     print('Ricerca automatica da C: in chat, file e cartella OK',flush=True)
    return
   if '--quick' in sys.argv:return
   if '--api' in sys.argv:
    sys.path.insert(0,str(root/'scripts'))
    from test_api import laboratory,seen
    import secrets
    real='--github' in sys.argv
    with laboratory(real) as (gw_port,key):
     do('Ricorda che preferisco il blu cobalto','Lo ricorderò')
     nav('Motori e API')
     page.locator('.providerpick').filter(has_text='FreeLLMAPI').click()
     snap('api')
     page.set_viewport_size({'width':1000,'height':685})
     assert page.evaluate('document.querySelector("main").scrollWidth<=document.querySelector("main").clientWidth+2')
     page.set_viewport_size({'width':1380,'height':875})
     page.get_by_label('Porta FreeLLMAPI').fill(gw_port)
     if real:
      page.get_by_label('Chiave API').fill('iris-dummy-test-key')
      button('Carica modelli')
      page.locator('.apiresult.bad').wait_for()
      assert 'Chiave' in page.locator('.apiresult').inner_text()
     page.get_by_label('Chiave API').fill(key)
     button('Carica modelli')
     page.locator('select[aria-label="Modelli disponibili"] option[value="iris-prova"]').wait_for(state='attached')
     page.get_by_label('Modelli disponibili').select_option('iris-prova')
     button('Prova API')
     page.get_by_text('Risposta ricevuta da',exact=False).first.wait_for()
     button('Salva e attiva FreeLLMAPI')
     page.wait_for_selector('.composer')
     assert 'FreeLLMAPI' in page.locator('.engine').inner_text()
     assert 'voce locale' in page.locator('.private').inner_text()
     assert key not in str(page.evaluate("window.iris.invoke('motori')"))
     page.reload()
     page.wait_for_selector('.composer')
     page.get_by_text('FreeLLMAPI',exact=True).first.wait_for()
     do('Esempio uno','Risposta di prova ambra')
     assert 'FreeLLMAPI' in page.locator('.msg.model .by').last.inner_text()
     do('Esempio due','Risposta di prova ambra')
     assert 'blu cobalto' not in str(seen) and 'Esempio uno' in str(seen[-1])
     total=len(seen)
     page.reload()
     page.wait_for_selector('.composer')
     until("document.querySelector('.msg.model .by small')?.textContent.includes('FreeLLMAPI')")
     do('Che ore sono?')
     clock=page.locator('.msg.model .md').last.inner_text()
     assert re.search(r'\d{1,2}[:.]\d{2}',clock) or 'ora locale' in clock.lower(),clock
     assert len(seen)==total
     print('OK catalogo, chat, chiave salvata, privacy e comandi locali. Gateway GitHub =',real,flush=True)
     if not real:
      do('Limite prova. Rispondi con il solo numero. Quanto fa 6 per 7?', '42',120000)
      assert 'API non disponibile' in page.locator('.msg.model .by').last.inner_text()
      do('Attendi prova')
      page.keyboard.press('Escape')
      page.get_by_text('Risposta interrotta.',exact=True).first.wait_for()
      print('OK errore 429, ripiego Ollama e interruzione',flush=True)
     nav('Motori e API')
     assert page.get_by_label('Chiave API').input_value()==''
     page.get_by_title('Rimuovi chiave').click()
     button('Conferma')
     page.get_by_text('Chiave rimossa da IRIS.',exact=True).first.wait_for()
     result=page.evaluate("window.iris.invoke('motori')")
     assert result['active']=='local' and not result['free']['hasKey']
     page.locator('.providerpick').filter(has_text='Hack Club AI').click()
     button('Salva e attiva Hack Club AI')
     page.locator('.apiresult.bad').wait_for()
     assert 'chiave' in page.locator('.apiresult').inner_text().lower()
     assert not errors,errors
     print('API OK cancellazione, chiave obbligatoria Hack Club',flush=True)
     return
   if '--extra' in sys.argv:
    page.evaluate("""()=>{let m=navigator.mediaDevices;let g=m.getUserMedia.bind(m);m.getUserMedia=async c=>{let s=await g(c);window.qaTracks=s.getTracks();return s}}""")
    page.locator('[title="Fotocamera"]').click()
    until("document.querySelector('video')?.videoWidth>0")
    assert page.evaluate("window.qaTracks.map(t=>t.kind)")==['video']
    button('Scatta e allega')
    until("window.qaTracks.every(t=>t.readyState==='ended')")
    page.locator('[title="Anteprima allegato"]').click()
    until("document.querySelector('.preview img')?.naturalWidth>0")
    page.keyboard.press('Escape')
    page.locator('[title="Rimuovi"]').click()
    print('FOTOCAMERA simulata + anteprima + arresto OK',flush=True)
    nav('Impostazioni')
    button('Prova microfono')
    until("window.qaTracks.some(t=>t.kind==='audio'&&t.readyState==='live')")
    page.get_by_text('Prova microfono',exact=True).first.wait_for(timeout=15000)
    assert page.evaluate("window.qaTracks.every(t=>t.readyState==='ended')")
    assert page.evaluate("window.iris.invoke('get-history')")==[]
    print('PROVA di 10 s + arresto automatico senza trascrizione OK',flush=True)
    nav('Assistente')
    page.keyboard.press('Control+m')
    page.get_by_text('Ti ascolto',exact=True).first.wait_for()
    page.keyboard.press('Escape')
    until("window.qaTracks.every(t=>t.readyState==='ended')")
    print('MIC manuale Ctrl+M e Esc OK',flush=True)
    web_map=[]
    ops_before=len(page.evaluate("window.iris.invoke('tool-operations')"))
    for phrase in ('Cerca sul web astronomia','Mappa di Roma'):
     do(phrase)
     answer=page.locator('.msg.model .md').last.inner_text()
     assert answer.strip() and page.get_by_role('dialog').count()==0,answer
     web_map.append(answer.lower())
    ops=page.evaluate("window.iris.invoke('tool-operations')")[ops_before:]
    executed={op['tool'] for op in ops if op.get('status')=='ok' and op.get('dryRun') is not True}
    assert ('web_search' in executed or 'web_lookup' in executed) and 'open_map' in executed,(web_map,executed,ops)
    assert any(k in web_map[0] for k in ('astronom','ricerca','web','wikipedia')),web_map[0]
    assert any(k in web_map[1] for k in ('roma','mappa','openstreetmap')),web_map[1]
    assert not errors,errors
    print('Ricerca web e mappe automatiche senza conferma OK',flush=True)
    for phrase,city in [('meteo?', 'San Giovanni Rotondo'),('Meteo a Milano','Milano')]:
     do(phrase,'Open-Meteo',30000)
     assert city in page.locator('.msg.model .md').last.inner_text()
     assert page.get_by_role('dialog').count()==0
    print('Meteo reale automatico OK',flush=True)
    # Observe the real decoder and audio sources. All audio still goes through Web Audio.
    page.evaluate("""()=>{
     const decode=AudioContext.prototype.decodeAudioData, start=AudioBufferSourceNode.prototype.start
     window.audioEvents=[]
     AudioContext.prototype.decodeAudioData=async function(...args){
       const audio=await decode.apply(this,args)
       if(audio.duration>0)window.audioEvents.push('decoded')
       return audio
     }
     AudioBufferSourceNode.prototype.start=function(...args){
       window.audioEvents.push('started')
       this.addEventListener('ended',()=>window.audioEvents.push('ended'),{once:true})
       return start.apply(this,args)
     }
    }""")
    page.locator('[title="Leggi ad alta voce"]').last.click()
    until("window.audioEvents.filter(x=>x==='started').length>=2",timeout=55000)
    events=page.evaluate("window.audioEvents")
    assert events[:2]==['decoded','started'] and events.count('ended')>=1 and events.count('decoded')>=2,events
    page.keyboard.press('Escape')
    until("window.audioEvents.filter(x=>x==='ended').length===window.audioEvents.filter(x=>x==='started').length")
    assert not errors,errors
    print('TTS reale a frasi, ordine di riproduzione e arresto OK',events,flush=True)
    return
   import zipfile
   fixture=Path(profile)/'prova.docx'
   with zipfile.ZipFile(fixture,'w',zipfile.ZIP_DEFLATED) as z:
    z.writestr('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Il nome del pianeta è Ambra.</w:t></w:r></w:p></w:body></w:document>')
   page.evaluate("""()=>{const f=document.createElement('input');f.type='file';f.id='sim';f.hidden=true;document.body.appendChild(f)}""")
   page.locator('#sim').set_input_files(str(fixture))
   page.evaluate("""()=>{const input=document.querySelector('#sim'), transfer=new DataTransfer();transfer.items.add(input.files[0]);document.querySelector('.chat').dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true}));input.remove()}""")
   page.locator('[title="Anteprima allegato"]').click()
   assert 'Ambra' in page.locator('pre').inner_text()
   snap('allegato')
   page.locator('[title="Chiudi anteprima"]').click()
   if '--documento' in sys.argv:
    do('Come si chiama il pianeta nel documento? Rispondi con il solo nome.', 'Ambra',120000)
    assert 'Il nome del pianeta' not in str(page.evaluate("window.iris.invoke('get-history')"))
    print('DOCUMENTO + CHAT locale OK',flush=True)
    return
   page.locator('[title="Rimuovi"]').click()
   assert page.locator('.attached').count()==0
   print('Documento trascinato, anteprima e rimozione OK',flush=True)
   if '--voice' in sys.argv:
    nav('Impostazioni')
    sel=page.locator('.micsettings select')
    until("document.querySelector('.micsettings select')?.options.length>1")
    print('ingressi simulati',page.locator('.micsettings option').all_text_contents(),flush=True)
    sel.select_option(index=1)
    output=page.get_by_label('Uscita audio',exact=True)
    print('uscite simulate',output.locator('option').all_text_contents(),flush=True)
    if output.locator('option').count()>1:output.select_option(index=1)
    sink=output.input_value()
    page.get_by_label('Volume di IRIS').fill('64')
    mic=sel.input_value()
    assert mic
    page.wait_for_timeout(300)
    page.reload();page.wait_for_selector('.composer');nav('Impostazioni')
    until("document.querySelector('.micsettings select')?.value.length>0")
    assert sel.input_value()==mic
    assert page.get_by_label('Volume di IRIS').input_value()=='64'
    assert output.input_value()==sink
    page.evaluate("""()=>{const f=AudioContext.prototype.setSinkId;AudioContext.prototype.setSinkId=async function(id){await f.call(this,id);window.qaSink=this.sinkId}}""")
    button('Prova la voce')
    page.get_by_text('Interrompi voce',exact=True).first.wait_for()
    page.get_by_text('Prova la voce',exact=True).first.wait_for()
    if sink:assert page.evaluate('window.qaSink')==sink
    print('Volume + output OK',flush=True)
    page.evaluate("""()=>{let m=navigator.mediaDevices;let g=m.getUserMedia.bind(m);m.getUserMedia=async c=>{window.qaAudio=c.audio;const s=await g(c);window.qaTrack=s.getAudioTracks()[0];return s}}""")
    button('Prova microfono')
    page.get_by_text('Segnale rilevato',exact=True).wait_for(timeout=9500)
    assert page.evaluate('window.qaAudio.deviceId.exact')==mic
    assert page.evaluate('window.qaTrack.getSettings().deviceId')==mic
    assert page.evaluate('window.qaTrack.readyState')=='live'
    snap('probe')
    button('Termina prova')
    assert page.evaluate('window.qaTrack.readyState')=='ended'
    assert page.evaluate("window.iris.invoke('get-history')")==[]
    button('Prova microfono')
    until("window.qaTrack.readyState==='live'")
    page.evaluate("window.qaTrack.dispatchEvent(new Event('ended'))")
    page.get_by_text('Microfono scollegato.',exact=False).first.wait_for()
    assert page.evaluate('window.qaTrack.readyState')=='ended'
    assert page.evaluate("window.iris.invoke('get-settings').then(x=>x.wake)") is False
    sel.select_option(index=0)
    button('Prova microfono')
    until("window.qaTrack.readyState==='live'")
    assert not page.evaluate('!!window.qaAudio.deviceId')
    sel.select_option(index=1)
    until("window.qaTrack.readyState==='ended'")
    print('MIC selection + persistence + level + disconnect + switch PASSED',flush=True)
    nav('Assistente')
    page.get_by_role('button',name='Voce',exact=True).click()
    page.get_by_role('switch',name='Attiva Hey IRIS').click()
    page.locator('.md').last.get_by_text('Sono le',exact=False).first.wait_for(timeout=60000)
    print('WAKE + SPEECH + COMMAND passed',flush=True)
    assert page.evaluate('window.qaTrack.getSettings().deviceId')==mic
    page.get_by_role('switch',name='Attiva Hey IRIS').click()
    print('Voice reset',page.locator('.miczone').inner_text(),flush=True)
    page.locator('[title="Cancella conversazione"]').click()
    button('Conferma')
    page.wait_for_selector('.welcome')
    if '--only-voice' in sys.argv:return
   do('Ricordami domani alle otto di prendere i libri')
   do('Timer di 2 secondi')
   page.reload()
   page.wait_for_selector('.composer')
   nav('Agenda')
   page.locator('.event.over').first.wait_for()
   assert 'libri' in page.locator('.plan').inner_text().lower()
   snap('agenda')
   button('+5 minuti')
   until("document.querySelectorAll('.event.over').length===0")
   assert page.locator('.event').count()==2
   page.get_by_placeholder('Ad esempio, prendere i libri').fill('Verifica salvataggio')
   button('Aggiungi promemoria')
   until("document.querySelectorAll('.event').length===3")
   page.locator('.event button[title="Annulla avviso"]').first.click()
   button('Conferma')
   until("document.querySelectorAll('.event').length===2")
   nav('Assistente')
   do('Agenda','libri')
   print('AGENDA persist + timer + snooze + cancel + voice intent OK',flush=True)
   if '--agenda' in sys.argv:return
   do('Che ore sono?')
   clock=page.locator('.msg.model .md').last.inner_text()
   assert re.search(r'\d{1,2}[:.]\d{2}',clock) or 'ora locale' in clock.lower(),clock
   do('Crea una nota: Colore di prova zaffiro')
   nav('Note')
   page.locator('.noteslist').filter(has_text='zaffiro').first.wait_for()
   page.locator('.editor textarea').fill('Colore di prova zaffiro 42')
   nav('Memoria');nav('Note')
   assert 'zaffiro 42' in page.locator('.editor textarea').input_value()
   button('Salva nota')
   page.wait_for_timeout(400);snap('notes')
   nav('Assistente');do('Leggi le note','zaffiro 42')
   do('Ricorda che preferisco il blu')
   nav('Memoria');page.locator('.fact').filter(has_text='blu').first.wait_for()
   nav('Routine');page.locator('input[placeholder="Ad esempio, Studio"]').fill('Pausa')
   page.locator('.settingsform select').first.select_option('pause')
   button('Aggiungi');button('Salva routine');button('Avvia');button('Esegui')
   page.locator('.msg.model .md').last.get_by_text('completata').wait_for()
   probe_file=Path(profile)/'file-da-non-eliminare.txt';probe_file.write_text('IRIS',encoding='utf8')
   do('Elimina il file '+str(probe_file))
   page.get_by_role('dialog').wait_for()
   button('Annulla');page.get_by_text('Operazione annullata.',exact=True).first.wait_for()
   assert probe_file.exists()
   nav('Strumenti');snap('tools')
   nav('Impostazioni');snap('settings')
   page.locator('input[placeholder="Il tuo nome"]').fill('Prova')
   button('Salva profilo')
   page.wait_for_timeout(400)
   page.reload()
   page.get_by_text('Operazione annullata.',exact=True).first.wait_for()
   until("window.iris.invoke('get-settings').then(x=>x.name==='Prova')")
   page.wait_for_function("()=>document.querySelector('.hello h1')?.textContent.includes('Prova')")
   assert page.evaluate("window.iris.invoke('get-settings').then(x=>x.name)")=='Prova'
   assert 'Prova' in page.locator('.hello h1').text_content()
   assert page.evaluate("window.iris.invoke('start-voice')")
   page.evaluate("window.iris.invoke('stop-voice')")
   print('local data, IPC, actions, voice OK',flush=True)
   page.locator('[title="Cancella conversazione"]').click()
   button('Conferma')
   page.wait_for_selector('.welcome')
   do('Rispondi con il solo numero. Quanto fa 6 per 7?', '42',120000)
   print('local model',page.locator('.md').last.inner_text()[:160],flush=True)
   provenance=page.locator('.msg.model .routing-detail').last.text_content()
   assert 'qwen3:8b' in provenance and 'modello testuale' in provenance,provenance
   nav('Motori e API')
   page.get_by_label('Modello locale',exact=True).select_option('ollama:qwen3:8b')
   until("window.iris.invoke('get-settings').then(x=>x.localModel==='ollama:qwen3:8b')")
   page.reload();page.wait_for_selector('.composer');nav('Motori e API')
   assert page.get_by_label('Modello locale',exact=True).input_value()=='ollama:qwen3:8b'
   page.get_by_label('Modello locale',exact=True).select_option('auto')
   until("window.iris.invoke('get-settings').then(x=>x.localModel==='auto')")
   nav('Assistente')
   print('Routing UI: provenienza, blocco persistente e ritorno automatico OK',flush=True)
   snap('chat')
   img=page.evaluate("""()=>{let c=document.createElement('canvas');c.width=300;c.height=200;let x=c.getContext('2d');x.fillStyle='#ff0000';x.fillRect(0,0,300,200);return c.toDataURL('image/jpeg').split(',')[1]}""")
   res=page.evaluate("""img=>window.iris.invoke('begin-chat',{text:'Qual è il colore dell’immagine? Rispondi con una parola in italiano.',image:img})""",img)
   print('vision',res,flush=True)
   assert 'ross' in res.get('text','').lower()
   assert res['routing']['task']=='vision' and 'vl' in res['routing']['model']
   # --- 3.0: modalità operative, voce multi-provider, plugin, MCP, agenti, visione, sviluppo ---
   modes=page.locator('.modebar .modebtn').all_inner_texts()
   print('modalità',modes,flush=True)
   assert len(modes)==5 and any('Voce continua' in m for m in modes)
   assert page.get_by_role('button',name='Voce',exact=True).count()==1
   nav('Impostazioni')
   vsel=page.get_by_label('Sintesi vocale',exact=True)
   vopts=vsel.locator('option').all_text_contents()
   print('provider voce',vopts,flush=True)
   assert len(vopts)==7
   vsel.select_option('elevenlabs')
   page.get_by_label('Chiave ElevenLabs').wait_for()
   assert page.get_by_text('Nessuna chiave',exact=True).count()>=1
   assert 'non sono verificabili senza una chiave' in page.locator('.voicemulti').inner_text()
   vsel.select_option('paola')
   button('Salva voce')
   page.get_by_text('Voce salvata.',exact=True).first.wait_for()

   page.get_by_label('Voce Piper',exact=True).select_option('it_IT-riccardo-x_low')
   page.get_by_label('Velocità Piper',exact=True).press('End')
   for _ in range(6):page.get_by_label('Velocità Piper',exact=True).press('ArrowLeft')
   page.get_by_label('Tono Piper',exact=True).press('End')
   page.get_by_label('Tono Piper',exact=True).press('ArrowLeft')
   button('Salva voce')
   until("window.iris.invoke('voce-config').then(x=>x.piper.voice==='it_IT-riccardo-x_low'&&x.piper.pitch===2&&x.piper.speed===1.2)")
   native=page.evaluate("window.iris.invoke('piper-status')")
   assert all(v['ready'] and v['runtime']=='piper.exe' for v in native['voices']),native
   assert page.evaluate('document.querySelector("main").scrollWidth<=document.querySelector("main").clientWidth+2')
   print('Piper UI: due voci native pronte, velocità e tono salvati OK',flush=True)
   print('voce multi-provider OK',flush=True)
   # plugin fixture written into the profile used by this test run
   import shutil
   pl=page.evaluate("window.iris.invoke('plugins-list').then(r=>r.dir)")
   pd=Path(pl)/'demo';pd.mkdir(parents=True,exist_ok=True)
   (pd/'plugin.json').write_text(json.dumps({"id":"demo","name":"Demo Plugin","version":"1.0.0","description":"Plugin di prova E2E","permissions":["filesystem:read"],"tools":[{"name":"echo","description":"Ripete il testo","params":{"text":{"type":"string","description":"Testo","required":True}}}]}),encoding='utf8')
   (pd/'main.cjs').write_text("module.exports={async call(tool,args,ctx){if(tool!=='echo')throw Error('strumento sconosciuto');return {echo:String(args.text),perms:ctx.granted}}}",encoding='utf8')
   nav('Estensioni');button('Aggiorna')
   page.get_by_text('Demo Plugin',exact=False).first.wait_for()
   page.locator('.cardrow').filter(has_text='Demo Plugin').get_by_role('button',name='Attiva',exact=True).click()
   page.get_by_role('dialog').get_by_text('Attivare il plugin',exact=False).wait_for()
   approve_fixture(proc,'Attivare il plugin demo?')
   page.get_by_role('dialog').get_by_role('button',name='Attiva plugin',exact=True).click()
   page.locator('.cardrow').filter(has_text='Demo Plugin').get_by_text('Attivo',exact=True).wait_for()
   page.get_by_text('plugin.demo.echo',exact=True).first.wait_for()
   r=page.evaluate("window.iris.invoke('tool-run','plugin.demo.echo',{text:'ciao plugin'})")
   assert r['status']=='approval_required',r
   approve_fixture(proc,'Autorizzare plugin.demo.echo?')
   r2=page.evaluate("id=>Promise.race([window.iris.invoke('tool-approve',id),new Promise((_,reject)=>setTimeout(()=>reject(Error('Conferma scaduta')),20000))])",r['approvalId'])
   assert r2['status']=='ok' and r2['result']['echo']=='ciao plugin' and r2['result']['perms']==['filesystem:read'],r2
   print('plugin isolato OK',flush=True)
   nodeexe=shutil.which('node')
   page.get_by_label('ID',exact=True).fill('echo')
   page.get_by_label('Nome visualizzato').fill('Echo MCP')
   page.get_by_label('Comando',exact=True).fill(nodeexe)
   page.get_by_label('Argomenti (array JSON)').fill(json.dumps([str(root/'test'/'fixtures'/'mcp-echo.cjs')]))
   button('Salva server MCP')
   page.get_by_text('Echo MCP',exact=True).first.wait_for()
   card=page.locator('.cardrow').filter(has_text='Echo MCP').filter(has=page.get_by_role('checkbox'))
   assert not card.get_by_role('checkbox').is_checked()
   card.get_by_role('checkbox').check()
   button('Connetti server MCP')
   approve_fixture(proc,'Avviare i server MCP?')
   page.get_by_role('dialog').get_by_role('button',name='Avvia server',exact=True).click()
   page.locator('.cardrow').filter(has_text='Echo MCP').get_by_text('Connesso',exact=True).wait_for()
   page.get_by_text('mcp.echo.echo',exact=True).first.wait_for()
   r=page.evaluate("window.iris.invoke('tool-run','mcp.echo.echo',{text:'ciao MCP'})")
   assert r['status']=='approval_required',r
   approve_fixture(proc,'Autorizzare mcp.echo.echo?')
   r2=page.evaluate("id=>Promise.race([window.iris.invoke('tool-approve',id),new Promise((_,reject)=>setTimeout(()=>reject(Error('Conferma scaduta')),20000))])",r['approvalId'])
   assert r2['status']=='ok' and 'ECO:ciao MCP' in r2['result']['text'],r2
   print('MCP stdio OK',flush=True)
   snap('estensioni')
   nav('Agenti')
   button('Attiva visione automatica')
   page.get_by_role('button',name='Disattiva visione',exact=True).wait_for()
   page.wait_for_timeout(1200)
   vs=page.evaluate("window.iris.invoke('vision-status')")
   print('visione',{k:vs.get(k) for k in ('running','active','private','reason','skipped')},flush=True)
   assert vs['running'] is True
   assert page.locator('.modebar .modestate').inner_text().find('Visione attiva')>=0
   button('Disattiva visione')
   page.get_by_role('button',name='Attiva visione automatica',exact=True).wait_for()
   assert page.evaluate("window.iris.invoke('vision-status').then(s=>s.running)") is False
   t=page.evaluate("window.iris.invoke('task-add',{kind:'tool',tool:'pc_info',args:{},prompt:'Info PC di prova',priority:1})")
   assert t.get('id'),t
   page.locator('.taskrow').filter(has_text='Info PC di prova').get_by_text('Completato',exact=True).wait_for(timeout=20000)
   page.get_by_label('Compito').fill('Rispondi con una sola parola: pronto')
   button('Avvia agente')
   page.locator('.taskrow').filter(has_text='Rispondi con una sola parola').get_by_text('Completato',exact=True).wait_for(timeout=90000)
   page.locator('.taskrow').get_by_text('File Agent', exact=True).first.wait_for()
   tc = page.evaluate("window.iris.invoke('task-add',{kind:'write',role:'File Agent',prompt:'Compito di prova da annullare subito',priority:2})")
   assert tc.get('id'), tc
   listed = page.evaluate("id=>window.iris.invoke('task-cancel',id)", tc['id'])
   assert isinstance(listed, list) and any(x.get('id') == tc['id'] for x in listed), listed
   print('agenti e coda OK', flush=True)
   snap('agenti')
   nav('Sviluppo')
   page.get_by_text('Sviluppo del codice non disponibile',exact=False).first.wait_for()
   print('sviluppo (solo sorgenti) OK',flush=True)
   assert not errors,errors
   print('ALL PASSED',flush=True)
  finally:
   if page:
    if '--live' not in sys.argv:
     try:
      print('end state',page.locator('body').inner_text(timeout=1200)[-650:])
      page.screenshot(path=str(qa/'end.png'),timeout=4000)
     except Exception:pass
    try:page.evaluate("window.iris.control('close')")
    except:pass
   try:proc.wait(timeout=6)
   except:proc.terminate()
if __name__=='__main__':main()
