"""Build a flat unsigned AMO ZIP and the corresponding public source ZIP."""
import json
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

base = Path(__file__).resolve().parent
ext = base / 'extension'
version = json.loads((ext/'manifest.json').read_text(encoding='utf-8'))['version']
files = sorted(ext.glob('*.*'))
source = files + [base/p for p in (
    'README.md', 'LICENSE', 'RELEASE.md', '.gitignore', '.gitattributes',
    'docs/INSTALL.md', 'docs/BUILD.md', 'docs/DESIGN.md', 'build.py',
    'tests/quota.cjs', 'tests/firefox.py', 'tests/pm-entry.js', 'tests/upgrade.py'
)]
outdir = base / 'dist'
outdir.mkdir(exist_ok=True)
for tag, paths, root in [('AMO',files,ext), ('source',source,base)]:
    out = outdir / f'ChatGPT-Resource-Bridge-v{version}-{tag}.zip'
    with ZipFile(out,'w') as z:
        for path in paths:
            entry=ZipInfo(path.relative_to(root).as_posix(),(2026,12,23,0,0,0))
            entry.external_attr=0o100644 << 16
            z.writestr(entry,path.read_bytes(),compress_type=ZIP_DEFLATED,compresslevel=9)
    with ZipFile(out) as z:
        assert z.testzip() is None
        if tag=='AMO': assert 'manifest.json' in z.namelist()
    print(out.name,out.stat().st_size)
