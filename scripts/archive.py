"""Package portable build outputs and public source files, never a user's profile."""
from pathlib import Path
import hashlib, json, zipfile, os
root = Path(__file__).resolve().parents[1]
os.chdir(root)
version = json.loads((root / 'package.json').read_text(encoding='utf8'))['version']
target = root / 'release'
app = target / ('IRIS Personale ' + version)
prefix = 'IRIS-Personale-' + version
def sha(file):
    with file.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()
def archive(name, files):
    out = target / (prefix + '-' + name + '.zip')
    temp = out.with_suffix('.partial')
    with zipfile.ZipFile(temp, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=2) as z:
        for folder in files:
            for f in sorted(folder.rglob('*')) if folder.is_dir() else [folder]:
                if f.is_file() and not f.is_symlink() and '__pycache__' not in f.parts:
                    z.write(f, f.relative_to(target if folder == app else root))
    with zipfile.ZipFile(temp) as z:
        if not z.namelist() or z.testzip() is not None:
            raise RuntimeError('Archivio non valido')
        print(out.name, len(z.namelist()), 'file verificati', flush=True)
    temp.replace(out)
    return out
sources = [root / n for n in ('src', 'assets', 'licenses', 'scripts', 'test', 'docs', '.github',
                              'README.md', 'README.it.md', 'CONTRIBUTING.md', 'CONTRIBUTING.it.md',
                              'SECURITY.md', 'SECURITY.it.md', 'CODE_OF_CONDUCT.md', 'CODE_OF_CONDUCT.it.md',
                              'ROADMAP.md', 'ROADMAP.it.md', 'SUPPORT.md', 'SUPPORT.it.md', 'CHANGELOG.md',
                              'LICENSE', 'LICENSE-IRIS.txt', 'NOTICE.txt', 'package.json', 'package-lock.json',
                              '.gitignore', 'run_build.bat')]
exe = app / 'IRIS 2.0 Personale.exe'
assert all(x.exists() for x in sources) and exe.exists()
files = [exe, archive('sorgenti', sources), archive('Windows-x64', [app])]
(target / (prefix + '-SHA256.txt')).write_text(''.join(f'{sha(x)}  {x.relative_to(target)}\n' for x in files), encoding='utf8')
