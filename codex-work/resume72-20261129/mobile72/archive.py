#!/usr/bin/env python3
"""Deterministic lossless per-game media archive with <=200 KiB transport parts."""
import argparse
import hashlib
import json
from pathlib import Path
import zipfile

from checkpoint import HERE, game_dir, pin, read, write


def digest(data):
    return hashlib.sha256(data).hexdigest()


def archive(key):
    folder = game_dir(key)
    media = read(folder / 'assets-manifest.json')
    files = {folder / x['file'] for x in media['assets']}
    files.update(p for p in (folder / 'evidence').iterdir() if p.is_file())
    files.update(folder / x for x in ['assets-manifest.json', 'observed-public-urls.json',
                                    'phone-observation.json', 'asset-source-metadata.json'])
    files = sorted(files)
    members = [{**pin(p), 'member': str(p.relative_to(HERE))} for p in files]
    manifest = {'schema': 'zplay.mobile72.archive-members/v1', 'sourceKey': key,
                'publicOnly': True, 'originalBytesPreserved': True, 'members': members}
    target = HERE / 'source-archives' / key
    target.mkdir(parents=True, exist_ok=True)
    zip_path = target / f'{key}-public-media.zip'
    with zipfile.ZipFile(zip_path, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        contents = [(m['member'], p.read_bytes()) for m, p in zip(members, files)]
        contents.append(('MEMBERS.sha256.json', (json.dumps(manifest, indent=2) + '\n').encode()))
        for name, data in sorted(contents):
            info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            info.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(info, data, compresslevel=9)
    with zipfile.ZipFile(zip_path) as z:
        assert z.testzip() is None
        for m in members:
            b = z.read(m['member'])
            assert len(b) == m['bytes'] and digest(b) == m['sha256']
    raw = zip_path.read_bytes()
    parts = []
    for i, start in enumerate(range(0, len(raw), 204800), 1):
        block = raw[start:start + 204800]
        path = target / f'{key}-public-media.part-{i:03d}'
        path.write_bytes(block)
        parts.append({**pin(path), 'ordinal': i,
            'expectedGitBlobSha1': hashlib.sha1(b'blob ' + str(len(block)).encode() + b'\0' + block).hexdigest()})
    assert b''.join((HERE.parent.parent.parent / p['path']).read_bytes() for p in parts) == raw
    report = {'schema': 'zplay.mobile72.archive/v1', 'sourceKey': key,
        'archive': pin(zip_path), 'members': members, 'memberCount': len(members),
        'memberBytes': sum(x['bytes'] for x in members), 'compression': 'zip-deflate-9-lossless',
        'deterministicMetadata': {'timestamp': '1980-01-01T00:00:00', 'unixMode': '0644'},
        'maxPartBytes': 204800, 'parts': parts, 'partsCount': len(parts),
        'remoteUploadPerformed': False,
        'reassembly': 'Concatenate parts in ordinal order, verify archive SHA256, then extract. MEMBERS.sha256.json pins every original file.'}
    write(target / 'archive.json', report)
    return {'archive': report['archive'], 'partsCount': len(parts),
            'memberCount': len(members), 'memberBytes': report['memberBytes']}


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--game', required=True)
    args = p.parse_args()
    print(json.dumps(archive(args.game)))
