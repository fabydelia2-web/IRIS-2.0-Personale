from pathlib import Path
import tempfile,subprocess,sys,zipfile,json,os
root=Path(__file__).resolve().parents[1]
def fixture():
    # Minimal page with real text, no personal documents are used.
    content=b'BT /F1 14 Tf 50 700 Td (Prova IRIS pianeta Ambra) Tj ET'
    objects=[b'<< /Type /Catalog /Pages 2 0 R >>',
             b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
             b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
             b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
             b'<< /Length %d >>\nstream\n'%len(content)+content+b'\nendstream']
    pdf=b'%PDF-1.4\n'
    offsets=[]
    for i,x in enumerate(objects,1):
        offsets.append(len(pdf))
        pdf+=b'%d 0 obj\n'%i+x+b'\nendobj\n'
    offset=len(pdf)
    return pdf+b'xref\n0 6\n0000000000 65535 f \n'+b''.join(b'%010d 00000 n \n'%x for x in offsets)+b'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n'%offset
def word(file,text):
    with zipfile.ZipFile(file,'w',zipfile.ZIP_DEFLATED) as z:
        z.writestr('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>'+text+'</w:t></w:r></w:p></w:body></w:document>')
with tempfile.TemporaryDirectory(prefix='iris-files-') as tmp:
    folder=Path(tmp)
    (folder/'test.pdf').write_bytes(fixture())
    word(folder/'test.docx','Prova IRIS pianeta Ambra &amp; città')
    word(folder/'max.docx','Test '+('abc '*18000))
    (folder/'err.pdf').write_bytes(b'PDF errato')
    (folder/'err.docx').write_bytes(b'DOCX errato')
    version=json.loads((root/'package.json').read_text())['version']
    app=root/'release'/('IRIS Personale '+version)/'resources'/'app' if '--packed' in sys.argv else root
    binary=root/'node_modules'/'electron'/'dist'/'electron.exe' if '--electron' in sys.argv else 'node'
    src=r"""
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs')
const {Worker}=require('node:worker_threads')
const read=file=>new Promise((resolve,reject)=>{
 const data=fs.readFileSync(path.join(process.env.IRIS_SAMPLE,file))
 const worker=new Worker(path.resolve('dist/document.cjs'),{workerData:{type:file.split('.')[1],data},resourceLimits:{maxOldGenerationSizeMb:256}})
 worker.once('error',reject);worker.once('message',r=>{worker.terminate();resolve(r)})
})
;(async()=>{
 for(const file of ['test.pdf','test.docx','max.docx','err.pdf','err.docx']){
  const result=await read(file)
  console.log(file,result.error||result.content.slice(0,40),result.truncated)
  if(file.startsWith('test'))assert.ok(result.content?.includes('Prova IRIS pianeta Ambra'))
  if(file==='test.docx')assert.ok(result.content.includes('& città'))
  if(file==='max.docx')assert.ok(result.content.length===14000&&result.truncated)
  if(file.startsWith('err'))assert.ok(result.error)
 }
 console.log('DOCUMENTI OK')
})().catch(err=>{console.error(err);process.exit(1)})
"""
    result=subprocess.run([binary,'-e',src],cwd=app,env={**os.environ,'IRIS_SAMPLE':str(folder),'ELECTRON_RUN_AS_NODE':'1'},timeout=40,capture_output=True,encoding='utf8')
    print(result.stdout)
    if result.stderr:print(result.stderr[:600])
    if result.returncode or 'DOCUMENTI OK' not in result.stdout:sys.exit(1)
