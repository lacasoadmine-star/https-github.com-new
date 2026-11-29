#!/usr/bin/env python3
"""Rebuild the exact mobile72 index and verify observed public media checkpoints.

This tool has no network, browser, deployment, wallet, or source-edit capability.
Binary inputs must first be fetched from URLs recorded in that game's observation.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
from pathlib import Path, PurePosixPath
from urllib.parse import unquote, urlsplit

HERE = Path(__file__).resolve().parent
TASK = HERE.parent
REPO = TASK.parent.parent
MEDIA = {'.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.mp3', '.ogg',
         '.wav', '.m4a', '.woff', '.woff2', '.ttf', '.otf', '.atlas', '.skel'}
MODULES = {'.mjs', '.js', '.css', '.html', '.tsx', '.ts'}
FEATURES = ['artwork', 'symbols', 'reels_or_board', 'multipliers', 'buttons',
            'tap_animation', 'audio', 'settings', 'startup', 'autoplay', 'rules']


def read(path):
    return json.loads(Path(path).read_text())


def write(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + '\n')


def pin(path):
    path = Path(path)
    data = path.read_bytes()
    return {'path': str(path.relative_to(REPO)) if path.is_relative_to(REPO) else str(path),
            'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}


def roster():
    source = read(TASK / 'roster-source-audit.json')
    ledger = read(TASK / 'execution-ledger.json')
    rows = sorted(source['games'], key=lambda x: x['executionOrdinal'])
    names = [x['name'] for x in rows]
    assert len(rows) == 72 and len(set(names)) == 72
    assert [x['executionOrdinal'] for x in rows] == list(range(1, 73))
    assert names == source['scope']['executionOrder'] == ledger['executionOrder']
    assert names[0] == 'Habesha Fortune 5'
    assert not {'Multi Hot 5', 'Foxy Hot 20'}.intersection(names)
    assert all(re.fullmatch(r'[a-z0-9]+', x['sourceKey']) for x in rows)
    return source, ledger, rows


def game_dir(key):
    matches = [g for g in roster()[2] if g['sourceKey'] == key]
    if len(matches) != 1:
        raise ValueError('Game key must be an exact existing roster key')
    g = matches[0]
    return HERE / 'games' / f"{g['executionOrdinal']:02d}-{key}"


def media_path(url, observation):
    u = urlsplit(url)
    if u.scheme != 'https' or u.username or u.password or u.fragment:
        raise ValueError('Only observed public HTTPS media URLs are admitted')
    if u.scheme + '://' + u.netloc != observation['origin']:
        raise ValueError('Media origin differs from the observed per-game origin')
    marker = observation['pathMarker']
    if marker not in u.path:
        raise ValueError('Media path is outside the observed dedicated game')
    if re.search(r'(?:^|&)(?:token|session|auth|key|signature)=', u.query, re.I):
        raise ValueError('Session-bearing media URLs cannot be checkpointed')
    raw = unquote(u.path.split(marker, 1)[1])
    if '\\' in raw or any(p in ('.', '..') for p in raw.split('/')):
        raise ValueError('Unsafe media path')
    tail = PurePosixPath(raw)
    if tail.is_absolute() or not tail.parts or tail.suffix.lower() not in MEDIA | {'.css'}:
        raise ValueError('Only public artwork/audio/font/animation data and observed CSS')
    return Path('assets', *tail.parts)


def accept(key, metadata_path):
    folder = game_dir(key)
    observed = read(folder / 'observed-public-urls.json')
    if observed['sourceKey'] != key:
        raise ValueError('Observation is assigned to another game')
    allowed = {x['url']: x for x in observed['urls']}
    records = read(metadata_path)
    if not isinstance(records, list):
        raise ValueError('Expected a list of downloaded asset metadata')
    target = folder / 'assets-manifest.json'
    manifest = read(target) if target.exists() else {
        'schema': 'zplay.mobile72.public-media/v1', 'sourceKey': key,
        'status': 'PUBLIC_MEDIA_COLLECTED_GAME_NOT_COMPLETE', 'assets': [],
        'sourceScriptsIncluded': False, 'productionTransactions': 0}
    indexed = {x['url']: x for x in manifest['assets']}
    for row in records:
        if row['url'] not in allowed or row.get('status') != 200:
            raise ValueError('A successful fetch of an exactly observed URL is required')
        relative = media_path(row['url'], observed)
        final = folder / relative
        pending = final.with_name(final.name + '.part')
        local = pending if pending.exists() else final
        p = pin(local)
        if p['bytes'] != row['bytes'] or p['sha256'] != row['sha256']:
            raise ValueError('Downloaded media bytes do not match the browser digest')
        if final.exists() and pin(final)['sha256'] != row['sha256']:
            raise ValueError('An existing media file cannot be silently replaced')
        if pending.exists():
            pending.replace(final)
        item = {k: v for k, v in row.items() if k != 'base64'}
        item['file'] = relative.as_posix()
        item['provenance'] = allowed[row['url']]
        item['localByteVerification'] = 'exact_sha256_and_size'
        discovery = row.get('observedBy', '')
        item['currentMobileUsage'] = (
            'declared_audio_resource_not_individually_played' if 'audio_resource_index' in discovery
            else 'loaded_css_reference_not_necessarily_rendered' if 'css' in discovery
            else 'requested_by_initial_mobile_document' if discovery == 'initial_mobile_network'
            else 'observed_native_resource_or_audio_instance')
        indexed[row['url']] = item
    manifest['assets'] = sorted(indexed.values(), key=lambda x: x['url'])
    manifest['assetUrlCount'] = len(manifest['assets'])
    unique = {x['file']: x for x in manifest['assets']}
    manifest['uniqueFileCount'] = len(unique)
    manifest['uniqueBytes'] = sum(x['bytes'] for x in unique.values())
    manifest['missingObservedUrls'] = observed.get('missing', [])
    write(target, manifest)
    return {k: manifest[k] for k in ['assetUrlCount', 'uniqueFileCount', 'uniqueBytes']}


def inventory_rows(obj):
    """Read manifest metadata, never manufacture a role or a public URL."""
    out = []
    def visit(value, pointer='', hint=''):
        if isinstance(value, dict):
            name = value.get('file') or value.get('path') or value.get('name') or hint
            url = value.get('url') or value.get('sourceUrl') or value.get('sourceURL')
            suffix = Path(urlsplit(str(url or name)).path).suffix.lower()
            if suffix in MEDIA and any(k in value for k in ['sha256', 'bytes', 'size', 'url']):
                entry = {'pointer': pointer, 'name': name}
                for k in ['sha256', 'bytes', 'size', 'type', 'mime', 'kind', 'logicalRole',
                          'retrieval', 'originalName', 'source', 'fetchedAt']:
                    if k in value:
                        entry[k] = value[k]
                if url:
                    entry['recordedUrl'] = url
                out.append(entry)
            for k, v in value.items():
                if isinstance(v, (dict, list)):
                    visit(v, pointer + '/' + str(k), str(k))
        elif isinstance(value, list):
            for i, v in enumerate(value):
                visit(v, pointer + '/' + str(i), hint)
    visit(obj)
    return out


def source_package(row):
    path = REPO / row['path']
    result = {'path': row['path'], 'kind': row.get('kind', 'explicit_current_source'),
              'existsNow': path.is_dir(), 'moduleFiles': [], 'localMediaFiles': []}
    if path.is_dir():
        for p in sorted(path.rglob('*')):
            if not p.is_file() or any(x in p.parts for x in ['node_modules', '.git']):
                continue
            if p.suffix.lower() in MODULES:
                result['moduleFiles'].append(pin(p))
            elif p.suffix.lower() in MEDIA:
                result['localMediaFiles'].append({**pin(p), 'usageClass':
                    'reference_evidence_only' if any('evidence' in s for s in p.parts)
                    else 'source_media_usage_unverified'})
    result['interpretation'] = 'Source/media presence only; no current visual parity or release claim.'
    return result


def build():
    source, ledger, rows = roster()
    overrides = read(HERE / 'source-overrides.json')
    ledger_rows = {x['name']: x for x in ledger['games']}
    inputs = [TASK / n for n in ['roster-source-audit.json', 'execution-ledger.json',
                                'next-queue-source-inventory.json']]
    games = []
    for g in rows:
        key = g['sourceKey']
        extra = overrides.get(g['name'], {})
        folder = game_dir(key)
        folder.mkdir(parents=True, exist_ok=True)
        package_map = {x['path']: x for x in g['sourcePackages']}
        for path in extra.get('sourcePackages', []):
            package_map[path] = {'path': path, 'kind': 'explicit_current_source'}
        packages = [source_package(x) for x in package_map.values()]
        inventory_paths = set(extra.get('assetInventories', []))
        for p in package_map:
            root = REPO / p
            if root.is_dir():
                for f in root.rglob('*.json'):
                    if any(n in f.name.lower() for n in ['asset', 'manifest']):
                        inventory_paths.add(str(f.relative_to(REPO)))
        collected = folder / 'assets-manifest.json'
        if collected.exists():
            inventory_paths.add(str(collected.relative_to(REPO)))
        inventories = []
        for path in sorted(inventory_paths):
            p = REPO / path
            if not p.is_file():
                inventories.append({'path': path, 'exists': False})
                continue
            obj = read(p)
            entries = inventory_rows(obj)
            inventories.append({**pin(p), 'exists': True, 'mediaEntries': entries,
                                'assessment': 'Inherited manifest claims; current collection is identified separately.'})
        features = {name: {'state': 'not_verified_for_current_mobile'} for name in FEATURES}
        features.update(extra.get('features', {}))
        observation_path = folder / 'phone-observation.json'
        observation = read(observation_path) if observation_path.exists() else None
        if observation:
            features.update(observation.get('features', {}))
        references = []
        for path in extra.get('phoneEvidence', []):
            p = REPO / path
            references.append({**pin(p), 'verification': 'inherited_current_task_observation'})
        if observation:
            references.append({**pin(observation_path), 'verification': 'observed_this_collection'})
        gaps = ['No game is accepted from this index, asset counts, cards or unit tests.']
        if not references:
            gaps.append('Current mobile demo/control/audio observation is not linked in this bounded index.')
        if not any(x['moduleFiles'] for x in packages):
            gaps.append('No dedicated executable module found in the inspected mapped source packages; other retained checkpoints are not ruled out.')
        if not any(x.get('mediaEntries') for x in inventories) and not any(x['localMediaFiles'] for x in packages):
            gaps.append('No native media inventory found in the inspected mapped packages.')
        gaps.extend(extra.get('gaps', []))
        item = {
            'schema': 'zplay.mobile72.game-index/v1', 'executionOrdinal': g['executionOrdinal'],
            'requestedOrdinal': g['requestedOrdinal'], 'name': g['name'], 'sourceKey': key,
            'collectionFolder': str(folder.relative_to(REPO)), 'done': False,
            'executionStateAtIndex': ledger_rows[g['name']]['state'],
            'indexStatus': 'CURRENT_MOBILE_MEDIA_COLLECTED' if collected.exists() else
                           ('EXISTING_PHONE_EVIDENCE_LINKED' if references else 'PREPARED_SOURCE_INDEX_ONLY'),
            'gameIds': g['gameIds'], 'routes': g['routes'],
            'officialReference': {**g['reference'], **extra.get('referenceUpdates', {}),
                'retainedSnapshotCurrentDemoReopened': g['reference'].get('currentDemoReopened'),
                'currentDemoReopened': bool(observation),
                'currentDemoReopenedByThisCollection': bool(observation),
                'currentVerification': observation.get('officialSourceVerification') if observation else None,
                'retainedUrlsAreNotFreshVerification': True},
            'sourcePackages': packages, 'nativeAssetInventories': inventories,
            'phoneObservations': references, 'features': features, 'gaps': gaps,
            'providerRuntimeSourceCopiedByThisCollection': False,
            'sourceIdentityRule': 'No name-derived IDs, guessed endpoints, or other-game media substitution.'}
        write(folder / 'index.json', item)
        games.append({k: item[k] for k in ['executionOrdinal', 'requestedOrdinal', 'name', 'sourceKey',
                     'collectionFolder', 'done', 'executionStateAtIndex', 'indexStatus', 'gameIds', 'routes',
                     'officialReference']})
        games[-1].update({'modulePackageCount': sum(bool(p['moduleFiles']) for p in packages),
                         'nativeInventoryCount': sum(bool(p.get('mediaEntries')) for p in inventories),
                         'phoneEvidenceCount': len(references),
                         'detail': str((folder / 'index.json').relative_to(REPO))})
    index = {'schema': 'zplay.mobile72.source-index/v1',
             'scope': 'Exact existing 72-game queue; preparation does not advance acceptance.',
             'inputPins': [pin(x) for x in inputs] + [pin(HERE / 'source-overrides.json')],
             'executionOrder': [x['name'] for x in rows],
             'activeAcceptanceGameAtIndex': ledger['currentAcceptanceGame'],
             'activeNextGameAtIndex': ledger['nextGame'],
             'completionClaim': False, 'games': games,
             'summary': {'games': len(games), 'doneByThisIndex': 0,
                 'currentMediaCollections': sum(x['indexStatus'] == 'CURRENT_MOBILE_MEDIA_COLLECTED' for x in games),
                 'gamesWithLinkedPhoneEvidence': sum(x['phoneEvidenceCount'] > 0 for x in games)}}
    write(HERE / 'index.json', index)
    return index['summary']


def verify():
    _, _, rows = roster()
    index = read(HERE / 'index.json')
    assert index['executionOrder'] == [x['name'] for x in rows]
    checked = 0
    for game in index['games']:
        directory = game_dir(game['sourceKey'])
        detail = read(directory / 'index.json')
        assert detail['name'] == game['name'] and detail['done'] is False
        assert detail['executionOrdinal'] == game['executionOrdinal']
        manifest_path = directory / 'assets-manifest.json'
        if not manifest_path.exists():
            continue
        observed = read(directory / 'observed-public-urls.json')
        allowed = {x['url'] for x in observed['urls']}
        manifest = read(manifest_path)
        for asset in manifest['assets']:
            assert asset['url'] in allowed
            assert media_path(asset['url'], observed).as_posix() == asset['file']
            actual = pin(directory / asset['file'])
            assert actual['bytes'] == asset['bytes'] and actual['sha256'] == asset['sha256']
            checked += 1
    assert not list(HERE.rglob('*.part')), 'Incomplete asset transport remains'
    return {'games': 72, 'exactOrderVerified': True, 'assetUrlPinsVerified': checked,
            'doneClaims': 0, 'productionTransactions': 0}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    commands.add_parser('build')
    commands.add_parser('verify')
    p = commands.add_parser('accept')
    p.add_argument('--game', required=True)
    p.add_argument('--metadata', type=Path, required=True)
    args = parser.parse_args()
    result = build() if args.command == 'build' else verify() if args.command == 'verify' else accept(args.game, args.metadata)
    print(json.dumps(result))


if __name__ == '__main__':
    main()
