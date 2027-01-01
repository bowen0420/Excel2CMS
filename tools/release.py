"""Build a fixed-manifest source archive and one offline HTML file. No network."""
import argparse
import io
import json
import re
import zipfile
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[1]


def check(ok, message):
    if not ok:
        raise SystemExit(message)


def read_entries():
    manifest = ROOT / 'tools/release-files.txt'
    names = manifest.read_text(encoding='utf-8').splitlines()
    check(len(names) == len(set(names)), 'Duplicate file in release manifest')
    entries = {}
    for name in sorted(names):
        part = PurePosixPath(name)
        check(name and str(part) == name and not part.is_absolute() and '..' not in part.parts
              and '\\' not in name, 'Unsafe release path')
        path = ROOT / name
        check(path.is_file() and path.resolve() == path, 'Missing or linked file: ' + name)
        entries[name] = path.read_bytes()
    return entries


def verify(entries):
    page = entries['dist/index.html']
    check(page.count(b'id="initial-state">null<') == 1, 'Use a clean build, never a review report')
    check(b"connect-src 'none'" in page, 'Offline policy missing')
    version = json.loads(entries['package.json'])['version']
    check(re.fullmatch(r'\d+\.\d+\.\d+', version), 'Unexpected version')
    check(json.loads(entries['extension/manifest.json'])['version'] == version, 'Extension version mismatch')
    check(('v' + version).encode() in page, 'UI version mismatch')
    for name, data in entries.items():
        if name.endswith('.xlsx'):
            with zipfile.ZipFile(io.BytesIO(data)) as workbook:
                check(workbook.testzip() is None, 'Broken workbook')
                check(all(n.endswith(('.xml', '.rels')) for n in workbook.namelist()), 'Unexpected workbook payload')
                data = b'\n'.join(workbook.read(n) for n in workbook.namelist())
        text = data.decode('utf-8-sig')
        if name.endswith('.json'):
            json.loads(text)
        if name.endswith('.md'):
            for link in re.findall(r'\]\(([^)\s]+)\)', text):
                if not link.startswith(('https://', '#')):
                    resolved = (ROOT / name).parent.joinpath(link).resolve().relative_to(ROOT).as_posix()
                    check(resolved in entries or any(p.startswith(resolved + '/') for p in entries),
                          'Broken release link: ' + link)
        check(not re.search(r'-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:/Users|/home)/[\w.-]+/|'
                            r'(?<![\w-])(?:ghp_|sk-proj-)[a-zA-Z0-9_-]{20,}', text),
              'Review local paths or credentials in ' + name)
    return version


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    entries = read_entries()
    version = verify(entries)
    destination = args.destination
    destination.mkdir(parents=True, exist_ok=True)
    html = destination / 'Excel2CMS.html'
    target = destination / ('Excel2CMS-' + version + '.zip')
    check(not html.exists() and not target.exists() and not (destination / ('Excel2CMS-Chrome-' + version + '.zip')).exists(), 'Choose a new output location')
    with zipfile.ZipFile(target, 'x') as bundle:
        for name, data in entries.items():
            info = zipfile.ZipInfo('Excel2CMS/' + name, (2027, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = (0o100755 if name == 'bin/excel2cms.cjs' else 0o100644) << 16
            bundle.writestr(info, data)
    with zipfile.ZipFile(target) as bundle:
        check(bundle.testzip() is None, 'Archive validation failed')
        for name, data in entries.items():
            check(bundle.read('Excel2CMS/' + name) == data, 'Mismatch in ' + name)
    with html.open('xb') as fp:
        fp.write(entries['dist/index.html'])
    extension = destination / ('Excel2CMS-Chrome-' + version + '.zip')
    files = {n.split('/', 1)[1]: data for n, data in entries.items() if n.startswith('extension/')}
    check(set(files) == {'manifest.json', 'popup.js', 'popup.html', 'inspect.js', 'form.js'},
          'Review the extension file list before publishing')
    files['LICENSE'] = entries['LICENSE']
    manifest = json.loads(files['manifest.json'])
    check(manifest['permissions'] == ['activeTab', 'scripting'] and
          not any(k in manifest for k in ('host_permissions', 'content_scripts', 'background')),
          'Unexpected extension permissions or background behavior')
    check(('v' + version).encode() in files['popup.html'], 'Popup version mismatch')
    with zipfile.ZipFile(extension, 'x') as bundle:
        for name, data in sorted(files.items()):
            info = zipfile.ZipInfo(name, (2027, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            bundle.writestr(info, data)
    with zipfile.ZipFile(extension) as bundle:
        check(bundle.testzip() is None and all(bundle.read(n) == data for n, data in files.items()),
              'Extension archive validation failed')
    print(f'Checked {len(entries)} source files. Created {target}, {html} and {extension}')


if __name__ == '__main__':
    main()
