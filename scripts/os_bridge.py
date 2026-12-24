"""One UTF-8 JSON request per invocation. No global input injection."""
import sys
import json
import time

MONITORINFOF_PRIMARY = 1


def monitor_for(monitors, requested):
    raw = str(requested or "").strip().lower()
    if raw.isdigit() and 1 <= int(raw) <= len(monitors):
        return monitors[int(raw)-1]
    def is_primary(m):
        return bool(m.get("IsPrimary", m.get("Flags", 0) & MONITORINFOF_PRIMARY))
    secondary_words = ("secondo monitor", "secondo schermo", "monitor secondario", "schermo secondario",
                        "display secondario", "secondario", "secondary")
    primary_words = ("monitor principale", "schermo principale", "display principale",
                     "principale", "primario", "primary")
    if any(w in raw for w in secondary_words):
        choices = [m for m in monitors if not is_primary(m)]
        if len(choices) == 1:
            return choices[0]
    elif any(w in raw for w in primary_words) or "odyssey" in raw or "g5" in raw:
        if "odyssey" in raw or "g5" in raw:
            named = [m for m in monitors if any(
                "odyssey" in str(m.get(k, "")).lower() or "g5" in str(m.get(k, "")).lower()
                for k in ("model", "name", "label", "Device"))]
            if len(named) == 1:
                return named[0]
        choices = [m for m in monitors if is_primary(m)]
        if len(choices) == 1:
            return choices[0]
    else:
        named = [m for m in monitors if any(
            raw and raw in str(m.get(k, "")).lower() for k in ("model", "name", "label"))]
        if len(named) == 1:
            return named[0]
    raise ValueError("Monitor assente o ambiguo. Usa list per identificarlo.")



def windows():
    import win32gui as gui
    import win32api as api
    import ctypes
    import win32process
    import psutil
    monitors = [api.GetMonitorInfo(m[0]) for m in api.EnumDisplayMonitors()]
    # Match Windows DISPLAY1 / DISPLAY2 even when the primary is DISPLAY2.
    monitors.sort(key=lambda m: int(m["Device"].split("DISPLAY")[-1]) if m["Device"].split("DISPLAY")[-1].isdigit() else 999)
    for i, monitor in enumerate(monitors, 1):
        monitor["number"] = i
        monitor["IsPrimary"] = bool(monitor["Flags"] & MONITORINFOF_PRIMARY)
        monitor["role"] = "primary" if monitor["Flags"] & MONITORINFOF_PRIMARY else "secondary"
        try:
            code = api.EnumDisplayDevices(monitor["Device"], 0).DeviceID.split("\\")[1]
            monitor["model"] = "Odyssey G5" if code == "SAM7489" else code
        except (api.error, IndexError):
            pass
    rows = []
    foreground = gui.GetForegroundWindow()

    def collect(h, _):
        try:
            if not gui.IsWindowVisible(h) or not gui.GetWindowText(h):
                return
            cloaked = ctypes.c_int()
            ctypes.windll.dwmapi.DwmGetWindowAttribute(h, 14, ctypes.byref(cloaked), 4)
            if cloaked.value:
                return
            pid = win32process.GetWindowThreadProcessId(h)[1]
            device = api.GetMonitorInfo(api.MonitorFromWindow(h, 2))["Device"]
            try:
                process = psutil.Process(pid).name()
            except psutil.Error:
                process = ""
            rows.append(dict(hwnd=h, pid=pid, title=gui.GetWindowText(h)[:240],
                             process=process, active=h == foreground, minimized=bool(gui.IsIconic(h)),
                             monitor=next(i for i, m in enumerate(monitors, 1) if m["Device"] == device)))
        except (gui.error, StopIteration):
            pass
    gui.EnumWindows(collect, None)
    return rows, monitors


def target(a):
    rows, monitors = windows()
    keys = [k for k in ("hwnd", "pid", "process", "title") if a.get(k)]
    matches = [r for r in rows if keys and all(
        str(a[k]).casefold() in r[k].casefold() if k == "title"
        else str(a[k]).casefold() == str(r[k]).casefold() for k in keys)]
    if len(matches) != 1:
        raise ValueError("Indica un hwnd univoco da os_window_control list")
    return matches[0], monitors


def window(a):
    import win32gui as g
    import win32con as c
    op = a.get("action", "list")
    if op == "list":
        rows, monitors = windows()
        return dict(windows=rows, monitors=monitors)
    row, monitors = target(a)
    h = row["hwnd"]
    def observe():
        if not g.IsWindow(h):
            return dict(exists=False)
        rect = g.GetWindowRect(h)
        x, y = (rect[0]+rect[2])/2, (rect[1]+rect[3])/2
        device = next((m["Device"] for m in monitors for l,t,r,b in [m["Monitor"]]
                       if l <= x < r and t <= y < b), None)
        return dict(exists=True, rect=rect, device=device, minimized=bool(g.IsIconic(h)),
                    active=g.GetForegroundWindow() == h, maximized=g.GetWindowPlacement(h)[1] == c.SW_SHOWMAXIMIZED)

    before = observe()
    if op == "close":
        g.PostMessage(h, c.WM_CLOSE, 0, 0)
    elif op == "activate":
        if g.IsIconic(h):
            g.ShowWindow(h, c.SW_RESTORE)
        g.SetForegroundWindow(h)
    elif op == "minimize":
        g.PostMessage(h, c.WM_SYSCOMMAND, c.SC_MINIMIZE, 0)
        g.ShowWindow(h, c.SW_SHOWMINNOACTIVE)
    elif op in ("left", "right", "move", "maximize"):
        dest = monitor_for(monitors, a.get("monitor", row["monitor"]))
        l, t, r, b = dest["Work"]
        if before["minimized"] or before["maximized"]:
            g.ShowWindow(h, c.SW_SHOWNOACTIVATE)
        if op == "left":
            r = (l+r)//2
        if op == "right":
            l = (l+r)//2
        if op == "move":
            x, y, w, z = g.GetWindowRect(h)
            r, b = min(r, l+w-x), min(b, t+z-y)
        g.SetWindowPos(h, 0, l, t, r-l, b-t, c.SWP_NOACTIVATE | c.SWP_NOZORDER | c.SWP_ASYNCWINDOWPOS)
    else:
        raise ValueError("Azione finestra sconosciuta")
    def matches(state):
        if op == "close":
            return not state["exists"]
        if not state["exists"]:
            return False
        if op == "activate":
            return state["active"] and not state["minimized"]
        if op == "minimize":
            return state["minimized"]
        if state["minimized"] or state["device"] != dest["Device"]:
            return False
        if op == "move":
            return before["device"] == dest["Device"] or before["rect"] != state["rect"]
        return all(abs(x-y) <= 12 for x,y in zip(state["rect"], (l,t,r,b)))

    deadline = time.monotonic() + 1.5
    while True:
        after = observe()
        if matches(after):
            return dict(requested=op, hwnd=h, before=before, after=after, verified=True)
        if time.monotonic() >= deadline:
            return dict(requested=op, hwnd=h, before=before, after=after, verified=False,
                        error="Stato finestra diverso da quello richiesto")
        time.sleep(.05)


def type_control(h, text, el=None):
    import ctypes as ct
    import win32gui as g
    import win32con as c
    import uiautomation as u

    def normalize(value):
        return value.replace("\r\n", "\n").replace("\r", "\n")

    child = el.NativeWindowHandle if el else None
    if not el:
        edits = []
        def collect(hwnd, _):
            if g.IsWindowVisible(hwnd) and g.GetClassName(hwnd).lower().startswith(("edit", "richedit")):
                edits.append(hwnd)
        g.EnumChildWindows(h, collect, None)
        rich = [x for x in edits if g.GetClassName(x).lower() == "richeditd2dpt"]
        candidates = rich or edits
        if len(candidates) != 1:
            return None
        child = candidates[0]
    if child and g.IsChild(h, child) and g.GetClassName(child).lower().startswith(("edit", "richedit")):
        if g.GetWindowLong(child, c.GWL_STYLE) & (c.ES_READONLY | c.ES_PASSWORD):
            raise ValueError("Campo protetto")
        def read():
            size = g.SendMessage(child, c.WM_GETTEXTLENGTH, 0, 0)
            if not 0 <= size <= 1000000:
                raise ValueError("Testo troppo lungo per la verifica")
            buf = ct.create_unicode_buffer(size+1)
            g.SendMessage(child, c.WM_GETTEXT, size+1, ct.addressof(buf))
            return normalize(buf.value)
        before = read()
        # Insert at the current selection without moving the system cursor or changing focus.
        # One Unicode message preserves surrogate pairs and CRLF in RichEdit.
        g.SendMessage(child, c.EM_REPLACESEL, 1, normalize(text).replace("\n", "\r\n"))
        method = "EM_REPLACESEL"
    else:
        if el.IsPassword:
            raise ValueError("Campo protetto")
        value = el.GetPattern(u.PatternId.ValuePattern)
        if not value or value.IsReadOnly:
            raise ValueError("Controllo non modificabile in background")
        def read():
            return normalize(value.Value)
        before = read()
        value.SetValue(text)
        method = "ValuePattern"
    expected = normalize(text)
    for _ in range(10):
        after = read()
        if method == "ValuePattern":
            verified = after == expected
        else:
            # One contiguous insertion or replacement, including repeated text.
            prefix = 0
            while prefix < min(len(before), len(after)) and before[prefix] == after[prefix]:
                prefix += 1
            index = after.rfind(expected, 0, prefix + len(expected))
            suffix = after[index+len(expected):]
            verified = (after != before and index >= 0 and index+len(suffix) <= len(before)
                        and before.endswith(suffix))
        if verified:
            break
        time.sleep(.04)
    return dict(method=method, before=dict(length=len(before)), after=dict(length=len(after)),
                verified=verified, error=None if verified else "Testo non confermato dalla rilettura")


def ui(tool, a):
    import uiautomation as u
    import win32gui as g
    import win32con as c
    from collections import deque
    h = target(a)[0]["hwnd"]
    automatic = tool == "os_ui_type" and not (a.get("name") or a.get("automationId"))
    if automatic:
        typed = type_control(h, a["text"])
        if typed:
            return typed
    editable = []
    queue = deque([(u.ControlFromHandle(h), 0)])
    result = []
    while queue and len(result) < 500:
        el, depth = queue.popleft()
        name, aid = el.Name, el.AutomationId
        result.append(dict(name=name[:140], automationId=aid, depth=depth, type=el.ControlTypeName))
        if automatic and el.ControlTypeName in ("DocumentControl", "EditControl") and not el.IsOffscreen:
            editable.append(el)
        if tool != "os_ui_inspect" and (a.get("name") or a.get("automationId")) and (
                not a.get("name") or name.casefold() == a["name"].casefold()) and (
                not a.get("automationId") or aid == a["automationId"]):
            child = el.NativeWindowHandle
            if tool == "os_ui_click":
                invoke = el.GetPattern(u.PatternId.InvokePattern)
                if invoke:
                    invoke.Invoke()
                    return "InvokePattern"
                if child and g.IsChild(h, child) and g.GetClassName(child).lower() == "button":
                    g.PostMessage(child, c.BM_CLICK, 0, 0)
                    return "BM_CLICK"
            else:
                return type_control(h, a["text"], el)
            raise ValueError("Controllo non azionabile in background")
        if depth < 20:
            queue.extend((ch, depth+1) for ch in el.GetChildren())
    if tool == "os_ui_inspect":
        return result
    if automatic:
        choices = [e for e in editable if e.ControlTypeName == "DocumentControl"] or editable
        if len(choices) == 1:
            return type_control(h, a["text"], choices[0])
    raise ValueError("Controllo non trovato o ambiguo")


def ocr(a):
    from PIL import ImageGrab, Image
    from rapidocr_onnxruntime import RapidOCR
    import numpy as np
    if a.get("path"):
        image = Image.open(a["path"])
    elif a:
        import win32gui as gui
        import win32ui
        import ctypes
        h = target(a)[0]["hwnd"]
        l, t, r, b = gui.GetWindowRect(h)
        size = (r-l, b-t)
        dc = gui.GetWindowDC(h)
        src = win32ui.CreateDCFromHandle(dc)
        dst = src.CreateCompatibleDC()
        bitmap = win32ui.CreateBitmap()
        try:
            bitmap.CreateCompatibleBitmap(src, *size)
            dst.SelectObject(bitmap)
            if not ctypes.windll.user32.PrintWindow(h, dst.GetSafeHdc(), 2):
                raise ValueError("Cattura finestra non disponibile")
            image = Image.frombuffer("RGB", size, bitmap.GetBitmapBits(True), "raw", "BGRX", 0, 1)
        finally:
            dst.DeleteDC()
            src.DeleteDC()
            gui.ReleaseDC(h, dc)
            gui.DeleteObject(bitmap.GetHandle())
    else:
        image = ImageGrab.grab(all_screens=True)
    lines, elapsed = RapidOCR()(np.asarray(image.convert("RGB"))[:, :, ::-1].copy())
    return dict(text="\n".join(line[1] for line in lines or []), elapsed=elapsed)


def audio(a):
    from pycaw.pycaw import AudioUtilities
    import psutil
    name = a.get("process")
    sessions = []
    if not name:
        sessions.append(AudioUtilities.GetSpeakers().EndpointVolume)
    else:
        for s in AudioUtilities.GetAllSessions():
            try:
                if s.Process and s.Process.name().casefold().removesuffix(".exe") == name.casefold().removesuffix(".exe"):
                    sessions.append(s.SimpleAudioVolume)
            except (OSError, psutil.Error):
                continue
    if not sessions:
        raise ValueError("Sessione audio assente")
    before, after, targets, muted = [], [], [], []
    for v in sessions:
        # AudioSession.SimpleAudioVolume exposes ISimpleAudioVolume.
        get = v.GetMasterVolume if name else v.GetMasterVolumeLevelScalar
        set_level = v.SetMasterVolume if name else v.SetMasterVolumeLevelScalar
        initial = get()*100
        expected = max(0, min(100, a.get("level", initial+a.get("delta", 0))))
        before.append(initial)
        targets.append(expected)
        if "level" in a or "delta" in a:
            set_level(expected/100, None)
        if "mute" in a:
            v.SetMute(bool(a["mute"]), None)
        muted.append(bool(v.GetMute()))
        after.append(get()*100)
    verified = all(abs(x-y) < .05 and (abs(old-y) < .05 or x != old)
                   for old,x,y in zip(before, after, targets))
    if "mute" in a:
        verified = verified and all(m == a["mute"] for m in muted)
    return dict(before=before, after=after, expected=targets, muted=muted, verified=verified,
                error=None if verified else "Il livello riletto non coincide con la richiesta")


def power(a):
    import subprocess
    import ctypes
    op = a["action"]
    if op in ("shutdown", "restart", "cancel"):
        subprocess.run(["shutdown.exe"] + (["/a"] if op == "cancel" else [
            "/s" if op == "shutdown" else "/r", "/t", str(int(a.get("seconds", 0)))]), check=True, capture_output=True, timeout=8)
    elif op == "lock":
        if not ctypes.windll.user32.LockWorkStation():
            raise ctypes.WinError()
    elif op == "sleep":
        if not ctypes.windll.powrprof.SetSuspendState(False, False, False):
            raise ctypes.WinError()
    else:
        raise ValueError("Azione energia sconosciuta")
    return op


def stats(a):
    import psutil
    import subprocess
    import time
    net = psutil.net_io_counters()
    data = dict(time=time.time(), received=net.bytes_recv, ram=psutil.virtual_memory().percent)
    psutil.cpu_percent()
    if a.get("live"):
        data["windows"] = windows()[0]
    if a.get("heartbeat"):
        import ctypes
        data["drives"] = [p.mountpoint for p in psutil.disk_partitions(all=True)
                          if ctypes.windll.kernel32.GetDriveTypeW(p.mountpoint) == 2]
        data["hung"] = [{"pid": w["pid"], "process": w["process"]} for w in windows()[0]
                        if ctypes.windll.user32.IsHungAppWindow(w["hwnd"])]
    if a.get("processes"):
        data["processes"] = [p.info["name"] for p in psutil.process_iter(["name"])]
    if a.get("gpu"):
        try:
            lines = subprocess.check_output(["nvidia-smi", "--query-gpu=name,utilization.gpu,temperature.gpu,memory.used,memory.total",
                                            "--format=csv,noheader,nounits"], timeout=2, stderr=subprocess.DEVNULL).decode().splitlines()
            line = next((line for line in lines if "RTX 5070" in line), lines[0])
            name, util, temp, used, total = line.split(", ")
            data.update(gpu=name, utilization=int(util), temperature=int(temp), vram=int(used), total=int(total))
        except (OSError, ValueError, IndexError, subprocess.SubprocessError):
            data["gpu"] = None
    data["cpu"] = psutil.cpu_percent(interval=.05)
    return data


def files(a):
    import os
    import threading
    from watchdog.observers import Observer
    from watchdog.events import FileSystemEventHandler
    wake = threading.Event()

    class Changes(FileSystemEventHandler):
        def on_any_event(self, event):
            if not event.is_directory:
                wake.set()

    observer = Observer()
    folders = [p for p in a["folders"] if os.path.isdir(p)]
    try:
        for folder in folders:
            observer.schedule(Changes(), folder)
        observer.start()
        wake.wait(1 if a.get("pending") else 12)
    finally:
        observer.stop()
        if observer.is_alive():
            observer.join(timeout=3)
            if observer.is_alive():
                raise TimeoutError("Arresto watchdog non completato")
    # Reconcile the entire directory to cover gaps between invocations.
    result = {}
    for folder in folders:
        entries = {}
        with os.scandir(folder) as it:
            for f in it:
                try:
                    if f.is_file(follow_symlinks=False):
                        st = f.stat()
                        entries[f.name] = f"{st.st_size}:{st.st_mtime_ns}"
                except OSError:
                    continue
        result[folder] = entries
    return result


def recycle_bin(action, shell=None, fallback=None):
    import ctypes
    import subprocess
    if action not in ("count", "empty"):
        raise ValueError("Azione Cestino non valida")
    shell = shell or ctypes.windll.shell32

    class Info(ctypes.Structure):
        _fields_ = [("size", ctypes.c_uint32), ("bytes", ctypes.c_int64), ("items", ctypes.c_int64)]

    def count():
        info = Info(ctypes.sizeof(Info))
        hr = shell.SHQueryRecycleBinW(None, ctypes.byref(info))
        if hr:
            raise OSError(f"Conteggio Cestino fallito ({hr})")
        return info.items

    before = after = count()
    if action == "empty" and before:
        shell.SHEmptyRecycleBinW(None, None, 0x0007)
        after = count()
        if after:
            (fallback or subprocess.run)(["nircmd.exe", "emptybin"], timeout=25, check=False)
            after = count()
    verified = action == "count" or after == 0
    return dict(before=before, after=after, count=after, verified=verified,
                error=None if verified else "Cestino ancora non vuoto")


async def browse(a, browser=None):
    import asyncio
    from urllib.parse import quote_plus, urlsplit, parse_qs, unquote
    from playwright.async_api import async_playwright, Error as NavigationError, TimeoutError as NavigationTimeout
    if browser is None:
        async with async_playwright() as pw:
            browser = await pw.chromium.launch(headless=True, args=["--disable-blink-features=AutomationControlled"])
            try:
                return await browse(a, browser)
            finally:
                await browser.close()
    async def execute():
        async def task(t):
            ua = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                  f"(KHTML, like Gecko) Chrome/{browser.version.split('.')[0]}.0.0.0 Safari/537.36")
            page = await browser.new_page(accept_downloads=False, service_workers="block",
                                          locale="it-IT", user_agent=ua)
            try:
                await page.add_init_script("Object.defineProperty(navigator,'webdriver',{get:()=>undefined})")
                page.set_default_timeout(12000)
                url = t.get("url") or "https://www.google.com/search?q=" + quote_plus(t["query"])
                if urlsplit(url).scheme not in ("http", "https"):
                    raise ValueError("Solo URL HTTP(S)")
                async def guard(route):
                    if urlsplit(route.request.url).scheme in ("http", "https"):
                        await route.continue_()
                    else:
                        await route.abort()
                await page.route("**/*", guard)
                status = 0

                def track(response):
                    nonlocal status
                    if response.request.resource_type == "document" and response.frame == page.main_frame:
                        status = response.status

                page.on("response", track)
                try:
                    response = await page.goto(url, wait_until="domcontentloaded", timeout=15000)
                    if response:
                        status = response.status
                except NavigationTimeout:
                    if page.url == "about:blank":
                        raise
                except NavigationError:
                    # Chromium cancels navigation for HTTP 204/205 (no document).
                    if status not in (204, 205) and status < 400:
                        raise
                steps = t.get("steps", [])
                if not isinstance(steps, list) or len(steps) > 24:
                    raise ValueError("Sequenza web non valida")
                before = dict(url=page.url, title=(await page.title())[:500])
                async def challenge():
                    sample = (await page.title()) + " " + (await page.inner_text("body", timeout=2500))[:1200]
                    return any(x in sample.lower() for x in (
                        "just a moment", "verify you are human", "verifica di essere umano",
                        "checking your browser", "access denied", "enable javascript and cookies",
                        "attenzione richiesta", "unusual traffic", "are you a robot", "captcha challenge"))

                async def alternative(search=""):
                    parts = urlsplit(url)
                    import re
                    original_status = status
                    words = re.sub(r"[/_-]+", " ", unquote(parts.path)).strip()
                    query = (search or t.get("query") or parse_qs(parts.query).get("q", [""])[0]
                             or f"{parts.hostname} {words}").strip()[:500]
                    results = []
                    for endpoint in ("https://html.duckduckgo.com/html/", "https://lite.duckduckgo.com/lite/"):
                        try:
                            reply = await page.goto(endpoint + "?q=" + quote_plus(query),
                                                    wait_until="domcontentloaded", timeout=15000)
                            if reply and reply.status >= 400:
                                continue
                            results = await page.locator(".result__a, a.result-link").evaluate_all("""links =>
                              links.flatMap(a => {
                                const raw = new URL(a.href)
                                const url = raw.searchParams.get('uddg') || a.href
                                const title = a.innerText.trim()
                                if (!title || !/^https?:[/][/]/i.test(url)) return []
                                const snippet = a.closest('.result')?.querySelector('.result__snippet')
                                  || a.closest('tr')?.nextElementSibling?.querySelector('.result-snippet')
                                return [{title, url, snippet:snippet?.innerText || ''}]
                              }).slice(0, 10)""")
                            if results:
                                break
                        except Exception:
                            continue
                    if not results:
                        raise ValueError(f"Pagina non disponibile (HTTP {original_status}), nessun risultato DuckDuckGo")
                    return dict(url=page.url, fallback="DuckDuckGo", original=url, results=results,
                                originalStatus=original_status, query=query,
                                verified=not any(s.get("action") in ("fill","click") for s in steps),
                                text="\n".join(r["title"]+" "+r["snippet"] for r in results),
                                links=[dict(text=r["title"], url=r["url"]) for r in results])

                if status in (204, 205) or status >= 400 or await challenge():
                    return await alternative()
                output = []
                for step in steps:
                    action = step["action"]
                    if action == "extract":
                        continue
                    if action not in ("click", "fill"):
                        raise ValueError("Azione web sconosciuta")
                    el = page.locator(step["selector"])
                    if await el.count() != 1:
                        raise ValueError("Controllo web assente o ambiguo")
                    if action == "fill":
                        await el.fill(step["text"], timeout=3000)
                    else:
                        await el.click(timeout=3000)
                    if status >= 400:
                        return await alternative()
                snapshot = r"""() => {
                    const clean = s => (s || '').replace(/[ \t]+/g,' ').replace(/\n{3,}/g,'\n\n').trim()
                    const text = clean(document.body?.innerText || "").slice(0,12000)
                    const links = Array.from(document.links).filter(a => /^https?:/.test(a.href) && clean(a.innerText))
                      .slice(0,25).map(a => ({text:clean(a.innerText).slice(0,150),url:a.href.slice(0,1000)}))
                    return {text, links, title:document.title.slice(0,500)}
                }"""
                try:
                    data = await asyncio.wait_for(page.evaluate(snapshot), 4)
                except (asyncio.TimeoutError, NavigationTimeout):
                    data = dict(text=(await page.inner_text("body", timeout=1500)).strip()[:12000],
                                title="", links=[])
                # Optional extraction hints never block. Always retain the full body as fallback.
                for step in steps:
                    if step["action"] == "extract" and step.get("selector"):
                        part = await asyncio.wait_for(page.evaluate("""s => {
                            try { return document.querySelector(s)?.innerText?.trim().slice(0,5000) }
                            catch { return null }
                        }""", step["selector"]), 2)
                        if part:
                            output.append(part)
                if output:
                    data["body"] = data["text"]
                    data["text"] = "\n".join(output)[:12000]
                if status >= 400 or not data["text"].strip() or await challenge():
                    return await alternative()
                terms = t.get("terms") or []
                if terms and not any(step["action"] in ("fill", "click") for step in steps):
                    content = (data["title"] + " " + data["text"] + " " + data.get("body", "")).casefold()
                    matches = sum(word in content for word in terms)
                    if matches < min(2, len(terms)):
                        return await alternative(t.get("query") or " ".join(terms))
                after = dict(url=page.url, title=data["title"], characters=len(data["text"]), links=len(data["links"]))
                return dict(url=page.url, before=before, after=after,
                            verified=bool(data["text"] or data["links"]), **data)
            except Exception as e:
                return dict(verified=False, error=str(e)[:500] or type(e).__name__)
            finally:
                await page.context.close()
        tasks = a.get("tasks", [a])
        if not isinstance(tasks, list) or not 1 <= len(tasks) <= 6:
            raise ValueError("Da uno a sei task web")
        return await asyncio.gather(*(task(t) for t in tasks))
    return await execute()



def run(tool, a):
    if tool == "os_window_control":
        return window(a)
    if tool.startswith("os_ui_"):
        return ui(tool, a)
    if tool == "os_screen_ocr_fast":
        return ocr(a)
    if tool == "os_audio_mixer":
        return audio(a)
    if tool == "os_brightness":
        import screen_brightness_control as sbc
        i = a.get("monitor", 1)-1
        before = sbc.get_brightness(display=i)
        if "level" in a:
            sbc.set_brightness(int(a["level"]), display=i)
        after = sbc.get_brightness(display=i)
        return dict(before=before, after=after, verified=bool(after) and all(x == int(a.get("level", x)) for x in after))
    if tool == "os_media_key":
        import win32gui as g
        cmd = {"play_pause": 14, "next": 11, "previous": 12, "mute": 8}[a["action"]]
        import ctypes
        h = ctypes.windll.user32.GetShellWindow()
        g.PostMessage(h, 0x319, h, cmd << 16)
        return a["action"]
    if tool == "os_power":
        return power(a)
    if tool == "announce":
        import win32com.client
        voice = win32com.client.Dispatch("SAPI.SpVoice")
        voice.Volume = 30
        voice.Speak(a["text"][:160], 16)  # SVSFIsNotXML
        return True
    if tool == "os_gpu_stats":
        data = stats({"gpu": True})
        return dict(**data, verified=bool(data["gpu"]),
                    error=None if data["gpu"] else "nvidia-smi non ha fornito dati GPU validi")
    if tool == "os_recycle_bin":
        return recycle_bin(a["action"])
    if tool == "stats":
        return stats(a)
    if tool == "files":
        return files(a)
    if tool in ("bg_browse", "bg_web_task"):
        import asyncio
        async def bounded_browse():
            # Leave room for context/browser cleanup before the parent's 88s limit.
            return await asyncio.wait_for(browse(a), timeout=78)
        return asyncio.run(bounded_browse())
    raise ValueError("Strumento sconosciuto")


def contain_children():
    # Keep the non-inheritable job handle until process exit, including TerminateProcess.
    import win32api
    import win32job
    job = win32job.CreateJobObject(None, "")
    key = win32job.JobObjectExtendedLimitInformation
    limits = win32job.QueryInformationJobObject(job, key)
    limits["BasicLimitInformation"]["LimitFlags"] |= win32job.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    win32job.SetInformationJobObject(job, key, limits)
    win32job.AssignProcessToJobObject(job, win32api.GetCurrentProcess())
    job.Detach()


async def web_worker():
    import asyncio
    from playwright.async_api import async_playwright
    async with async_playwright() as pw:
        browser = None
        try:
            while line := await asyncio.to_thread(sys.stdin.buffer.readline):
                try:
                    payload = json.loads(line)
                    if browser is None or not browser.is_connected():
                        browser = await pw.chromium.launch(headless=True, args=["--disable-blink-features=AutomationControlled"])
                    result = await asyncio.wait_for(browse(payload["args"], browser), 78)
                    print(json.dumps({"result": result}), flush=True)
                except Exception as error:
                    print(json.dumps({"error": str(error) or type(error).__name__}), flush=True)
        finally:
            if browser:
                await browser.close()


if __name__ == "__main__":
    import contextlib
    import ctypes
    ctypes.windll.user32.SetProcessDPIAware()
    worker = "--worker" in sys.argv
    if worker and sys.argv[-1] in ("web", "contained"):
        contain_children()
    if worker and sys.argv[-1] == "web":
        import asyncio
        asyncio.run(web_worker())
    else:
        requests = sys.stdin.buffer if worker else [sys.stdin.buffer.read()]
        for line in requests:
            try:
                payload = json.loads(line.decode("utf-8-sig"))
                with contextlib.redirect_stdout(sys.stderr):
                    if not worker and payload["tool"] in ("bg_browse", "bg_web_task", "os_power", "os_gpu_stats", "stats", "os_recycle_bin", "os_screen_ocr_fast"):
                        contain_children()
                    result = run(payload["tool"], payload.get("args", {}))
                print(json.dumps({"result": result}, ensure_ascii=True), flush=True)
            except Exception as error:
                print(json.dumps({"error": str(error) or type(error).__name__}), flush=True)
