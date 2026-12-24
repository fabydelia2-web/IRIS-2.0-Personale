from pathlib import Path
import csv
import json
import re
import subprocess


def git(*args):
    return subprocess.check_output(['git', *args])


def require(ok, message):
    if not ok:
        raise SystemExit(message)


lock = json.loads(Path('package-lock.json').read_text(encoding='utf8'))['packages']
version = json.loads(Path('package.json').read_text(encoding='utf8'))['version']
require(lock['']['version'] == version, 'Version mismatch / Versione incoerente')
rows = []
for key, package in lock.items():
    if not key:
        continue
    require(package['resolved'].startswith('https://registry.npmjs.org/') and
            package.get('integrity', '').startswith('sha512-'), 'Check dependency / Verifica dipendenza ' + key)
    rows.append([key.split('node_modules/')[-1], package['version'], package['license'], package['integrity']])
with open('docs/dependencies.csv', encoding='utf8', newline='') as f:
    require(list(csv.reader(f))[1:] == rows, 'Refresh inventory / Aggiorna inventario')

pages = ['README', 'CONTRIBUTING', 'CODE_OF_CONDUCT', 'SECURITY', 'SUPPORT', 'ROADMAP',
         'docs/INSTALL', 'docs/PRIVACY', 'docs/FAQ', 'docs/DEVELOPMENT', 'docs/LICENSES',
         'docs/RELEASE', 'docs/PUBLISH', 'docs/DISTRIBUTION', 'docs/BUILD-VERIFICATION',
         'docs/CODE-SIGNING', 'docs/KNOWN-VULNERABILITIES', 'docs/PROMOTION']
for page in pages:
    for suffix in ['.md', '.it.md']:
        path = Path(page + suffix)
        body = path.read_text(encoding='utf8')
        require(Path(page).name + ('.it.md' if suffix == '.md' else '.md') in body, str(path))
        for link in re.findall(r'\]\(([^)]+)\)', body):
            if not link.startswith(('https://', '#')):
                require((path.parent / link.split('#')[0]).is_file(), str(path) + ' -> ' + link)
        if page in ('README', 'docs/RELEASE'):
            require(version in body, str(path))
require(version in Path('CHANGELOG.md').read_text(encoding='utf8'), 'CHANGELOG.md')

for document in ('LICENSE', 'LICENSE-IRIS.txt', 'NOTICE.txt'):
    require(Path(document).is_file(), 'Missing / Mancante ' + document)
license_text = Path('LICENSE').read_text(encoding='utf8')
require('MIT License' in license_text and 'Harsh Pandey' in license_text, 'LICENSE credit / Credito LICENSE')
require('IRIS AI v1.2.3' in Path('NOTICE.txt').read_text(encoding='utf8'), 'NOTICE provenance / Provenienza NOTICE')

blocked = re.compile(
    r'(?i)(^|/)(\.env(?:\..*)?|id_rsa|credentials\.json|telegram-config\.json|iris_memory\.json|'
    r'AGENTS\.md|PROJECT_STATUS\.md|KNOWN_ISSUES\.md|ARCHITECTURE\.md|COLLAUDO\.md|EXPORT_MANIFEST\.md|'
    r'SPEC_3\.1\.0\.md|RELEASE_TEST_REPORT\.md)$|'
    r'\.(?:db|sqlite3?|log|pem|pfx|key|exe|msi|zip|tmp|pyc)$|'
    r'^(?:release|gateway|models|dist|backup|node_modules|qa)/')
for name in git('ls-files', '-z').decode().split('\0'):
    require(not blocked.search(name), 'Private or generated path / Percorso privato o generato ' + name)

# Do not display matches / Non mostrare i valori
secret = re.compile(rb'(?:\b\d{7,12}:[\w-]{30,50}\b|\b(?:gh[pousr]_|github_pat_|sk-|gsk_|AIza|xox[baprs]-|AKIA|hf_|glpat-)[a-zA-Z0-9_-]{14,}|-----BEGIN [\w ]*PRIVATE KEY|https?://[^/\s:]+:[^/\s]+@|Bearer [\w.-]{16,})')
objects = git('rev-list', '--all', '--objects').splitlines()
with subprocess.Popen(['git', 'cat-file', '--batch'], stdin=subprocess.PIPE, stdout=subprocess.PIPE) as proc:
    for row in objects:
        oid = row.split()[0]
        proc.stdin.write(oid + b'\n')
        proc.stdin.flush()
        _, kind, size = proc.stdout.readline().split()
        content = proc.stdout.read(int(size))
        proc.stdout.read(1)
        if kind != b'tree' and b'\0' not in content[:5000]:
            require(not secret.search(content), 'Review privately / Verifica in privato ' + oid.decode())
    proc.stdin.close()
    require(proc.wait() == 0, 'Git error / Errore Git')
print('Checks passed / Controlli superati', len(rows), len(pages), len(objects))
