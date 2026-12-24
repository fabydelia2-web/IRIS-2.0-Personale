from pathlib import Path
import struct
from playwright.sync_api import sync_playwright
base=Path(__file__).resolve().parents[1]/'assets'
with sync_playwright() as pw:
    b=pw.chromium.launch(headless=True)
    p=b.new_page(viewport={'width':256,'height':256})
    p.set_content('<style>body{margin:0}svg{display:block;width:100%;height:100%}</style>'+(base/'iris.svg').read_text())
    sizes=[16,24,32,48,64,128,256]
    header=struct.pack('<HHH',0,1,len(sizes))
    pos=6+16*len(sizes)
    images=[]
    for n in sizes:
        p.set_viewport_size({'width':n,'height':n})
        png=p.screenshot(omit_background=True)
        header+=struct.pack('<BBBBHHII',n%256,n%256,0,0,1,32,len(png),pos)
        images.append(png);pos+=len(png)
    b.close()
    (base/'iris.ico').write_bytes(header+b''.join(images))
    (base/'iris.png').write_bytes(images[-1])
