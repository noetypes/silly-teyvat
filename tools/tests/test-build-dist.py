#!/usr/bin/env python3
"""Distribution cleanup and commits are limited to the files the builder owns."""
import importlib.util
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

spec = importlib.util.spec_from_file_location('build_dist', Path(__file__).resolve().parents[1] / 'build-dist.py')
dist = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dist)


def git(folder, *args):
    return subprocess.check_output(['git', '-C', folder, *args], text=True).strip()


with TemporaryDirectory(prefix='teyvat-dist-') as work:
    root = Path(work)
    unrelated = root / 'another-project'
    unrelated.mkdir()
    git(unrelated, 'init', '-q')
    draft = unrelated / 'draft.txt'
    draft.write_text('other work')
    try:
        dist.build(unrelated, root / 'data')
    except ValueError as error:
        assert 'existing Silly Teyvat distribution' in str(error)
    else:
        raise AssertionError('An unrelated Git repository was accepted.')
    assert draft.read_text() == 'other work'

    source = root / 'source'
    source.mkdir()
    manifest = source / 'manifest.json'
    manifest.write_text(json.dumps({'display_name': 'Silly Teyvat', 'version': '0.69a'}))
    asset = source / 'module.js'
    asset.write_text('export {};')
    files = {'manifest.json': manifest, 'obsolete/module.js': asset}
    dist.planned = lambda _: (files, dist.sync.file_list(files))
    output = root / 'distribution'
    output.mkdir()
    git(output, 'init', '-q')
    git(output, 'config', 'user.name', 'Silly Teyvat test')
    git(output, 'config', 'user.email', 'test@example.invalid')
    paths = dist.build(output, root / 'data')[3]
    dist.commit(output, paths)
    assert git(output, 'ls-tree', '-r', '--name-only', 'HEAD').splitlines() == ['manifest.json', 'obsolete/module.js', 'package-files.json']

    work_file = output / 'draft.txt'
    work_file.write_text('leave staged')
    git(output, 'add', 'draft.txt')
    notes = output / 'obsolete' / 'notes.txt'
    notes.write_text('leave untracked')
    files = {'manifest.json': manifest, 'module.js': asset}
    total, _, removed, paths = dist.build(output, root / 'data')
    assert total == 3 and removed == 1
    assert notes.read_text() == 'leave untracked'
    assert work_file.read_text() == 'leave staged'
    _, _, removed, paths = dist.build(output, root / 'data')
    assert removed == 0 and 'obsolete/module.js' not in paths
    dist.commit(output, paths)
    assert git(output, 'ls-tree', '-r', '--name-only', 'HEAD').splitlines() == ['manifest.json', 'module.js', 'package-files.json']
    assert git(output, 'diff', '--cached', '--name-only') == 'draft.txt'

    # A failed build can have created a file that had no entry in the previous inventory.
    missing = source / 'later.js'
    for destination in (output, root / 'new-distribution'):
        files = {'new.js': asset, 'later.js': missing, 'manifest.json': manifest, 'module.js': asset}
        try:
            dist.build(destination, root / 'data')
        except FileNotFoundError:
            assert (destination / 'new.js').is_file()
        else:
            raise AssertionError('A distribution build did not report a missing source.')
        missing.write_text('export const ready = true;')
        dist.build(destination, root / 'data')
        assert (destination / 'later.js').read_text() == missing.read_text()
        assert json.loads((destination / 'package-files.json').read_text()) == {'files': sorted(files)}
        missing.unlink()

    files['obsolete/notes.txt'] = asset
    try:
        dist.build(output, root / 'data')
    except ValueError as error:
        assert 'overwrite an unrelated file' in str(error)
    else:
        raise AssertionError('A new distribution file overwrote an unrelated file.')
    assert notes.read_text() == 'leave untracked'

# Development sync keeps CSS layers on disk for local editing, but leaves them out of package-files.json.
assert dist.sync.BUILD_ONLY == dist.BUILD_ONLY
assert 'paimon-menu.css' in dist.sync.source_files(dist.sync.PREFIX)
shipped = {name: path for name, path in dist.sync.extension_files().items() if name not in dist.sync.BUILD_ONLY}
assert 'paimon-menu.css' not in shipped and 'style.css' in shipped
assert shipped['LICENSE'] == dist.data.REPO / 'LICENSE'

print('Distribution ownership, interrupted builds, stale-file cleanup and scoped commits passed.')
