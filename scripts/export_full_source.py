"""Create and verify the full public source archive in Documents/IRIS_Exports."""
from pathlib import Path
import hashlib
import zipfile

ROOT = Path(__file__).resolve().parents[1]
EXPORT_DIR = Path.home() / "Documents" / "IRIS_Exports"
ARCHIVE = EXPORT_DIR / "IRIS_FULL_SOURCE.zip"
FILES = [
    "src", "assets", "licenses", "scripts", "test", "docs", ".github",
    "README.md", "README.it.md", "CONTRIBUTING.md", "CONTRIBUTING.it.md",
    "SECURITY.md", "SECURITY.it.md", "CODE_OF_CONDUCT.md", "CODE_OF_CONDUCT.it.md",
    "ROADMAP.md", "ROADMAP.it.md", "SUPPORT.md", "SUPPORT.it.md", "CHANGELOG.md",
    "LICENSE", "LICENSE-IRIS.txt", "NOTICE.txt", "package.json", "package-lock.json",
    ".gitignore", "run_build.bat",
]

def files_under(path: Path):
    if path.is_file():
        yield path
    elif path.is_dir():
        for item in sorted(path.rglob("*")):
            if item.is_file() and not item.is_symlink() and "__pycache__" not in item.parts:
                yield item

def main():
    EXPORT_DIR.mkdir(parents=True, exist_ok=True)
    desktop = (Path.home() / "Desktop").resolve()
    if EXPORT_DIR.resolve().is_relative_to(desktop):
        raise SystemExit("Destinazione export non valida.")
    missing = [name for name in FILES if not (ROOT / name).exists()]
    if missing:
        raise SystemExit("File richiesti mancanti: " + ", ".join(missing))
    private_names = {"AGENTS.md", "PROJECT_STATUS.md", "KNOWN_ISSUES.md", "ARCHITECTURE.md",
                     "COLLAUDO.md", "EXPORT_MANIFEST.md", "SPEC_3.1.0.md", "RELEASE_TEST_REPORT.md"}
    from tempfile import NamedTemporaryFile
    with NamedTemporaryFile(dir=EXPORT_DIR, suffix=".partial", delete=False) as handle:
        partial = Path(handle.name)
    count = 0
    with zipfile.ZipFile(partial, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for name in FILES:
            for file in files_under(ROOT / name):
                if file.name in private_names or file.name.startswith(".env") or file.suffix in {".zip", ".log", ".tmp", ".pyc"}:
                    continue
                if not file.resolve().is_relative_to(ROOT) or "__pycache__" in file.parts:
                    continue
                archive.write(file, file.relative_to(ROOT).as_posix())
                count += 1
    with zipfile.ZipFile(partial) as archive:
        bad = archive.testzip()
        if bad or not archive.namelist():
            raise SystemExit("Verifica ZIP fallita: " + str(bad or "archivio vuoto"))
    partial.replace(ARCHIVE)
    digest = hashlib.sha256(ARCHIVE.read_bytes()).hexdigest()
    ARCHIVE.with_suffix(".zip.sha256").write_text(f"{digest}  {ARCHIVE.name}\n", encoding="ascii")
    legacy = desktop / ARCHIVE.name
    if legacy.is_file() and not legacy.is_symlink():
        previous = hashlib.sha256(legacy.read_bytes()).hexdigest()
        backup = EXPORT_DIR / f"IRIS_FULL_SOURCE-precedente-{previous[:12]}.zip"
        if not backup.exists():
            legacy.rename(backup)
        elif previous == hashlib.sha256(backup.read_bytes()).hexdigest():
            legacy.unlink()
        else:
            raise SystemExit("Impossibile archiviare lo ZIP precedente.")
    print(f"Percorso: {ARCHIVE}")
    print(f"Dimensione: {ARCHIVE.stat().st_size} byte")
    print(f"File inclusi: {count}")
    print(f"SHA-256: {digest}")
    print("Integrità ZIP: verificata")

if __name__ == "__main__":
    main()
