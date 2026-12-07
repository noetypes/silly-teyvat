#!/usr/bin/env python3
"""Build the GitHub-installable copy of the extension.

SillyTavern installs an extension by cloning a repository with manifest.json at its
root, so the distribution repository holds the installed extension folder: source
files plus real copies of its media from the data pack. Files that left the
extension are removed; the repository's .git folder is kept.
"""
import argparse
import importlib.util
import json
from pathlib import Path
import os
import shutil
import subprocess
from tempfile import NamedTemporaryFile


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(f'{name}.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


data = load('game-data')
sync = load('sync-live')
# Build inputs that players never load: style.css already contains every CSS layer.
BUILD_ONLY = set(load('build-css').LAYERS)


def planned(root):
    code = {name: path for name, path in sync.source_files(sync.PREFIX).items() if name not in BUILD_ONLY}
    media = {name[len(sync.PREFIX):]: info for name, info in data.entries().items() if name.startswith(sync.PREFIX)}
    data.validate(root, {sync.PREFIX + name: info for name, info in media.items()})
    files = {name: path for name, path in code.items()}
    files.update({name: data.source(root, sync.PREFIX + name) for name in media})
    return files, sync.file_list([*code, *media])


def inventory_files(state):
    names = state['files']
    if not isinstance(names, list) or 'manifest.json' not in names:
        raise ValueError('Missing extension inventory.')
    for name in names:
        if not isinstance(name, str) or '\\' in name or '\0' in name or any(part in ('', '.', '..', '.git') for part in name.split('/')):
            raise ValueError('Invalid path in the distribution inventory.')
    return set(names) | {sync.FILE_LIST}


def previous_files(out):
    """Only the inventory from a previous Silly Teyvat build grants cleanup ownership."""
    if not out.exists() or all(path.name == '.git' for path in out.iterdir()):
        return set()
    manifest, inventory = out / 'manifest.json', out / sync.FILE_LIST
    try:
        if manifest.is_symlink() or inventory.is_symlink():
            raise ValueError('Distribution metadata must be regular files.')
        state = json.loads(inventory.read_text())
        # The first build can stop after recording its inventory but before copying the manifest.
        if manifest.exists() or state.get('building') != 'Silly Teyvat':
            if json.loads(manifest.read_text()).get('display_name') != 'Silly Teyvat':
                raise ValueError('The manifest belongs to another extension.')
        return inventory_files(state)
    except (OSError, ValueError, TypeError, AttributeError, KeyError) as error:
        raise ValueError(f'{out} is not an existing Silly Teyvat distribution or an empty destination.') from error


def checked_target(out, name):
    target = out / name
    for parent in target.parents:
        if parent == out:
            break
        if parent.is_symlink() or parent.exists() and not parent.is_dir():
            raise ValueError(f'Cannot write through {parent}.')
    if target.is_dir() and not target.is_symlink():
        raise ValueError(f'Expected a file at {target}.')
    return target


def write_file(target, write):
    target.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=target.parent, delete=False) as stream:
        temporary = Path(stream.name)
        try:
            write(stream)
            stream.close()
            temporary.chmod(0o644)
            os.replace(temporary, target)
        finally:
            temporary.unlink(missing_ok=True)


def build(out, root):
    # A distribution must be separate from both the source checkout and the data pack.
    for protected in (data.REPO, root):
        if out == protected or protected in out.parents or out in protected.parents:
            raise ValueError(f'The distribution folder must be separate from {protected}.')
    previous = previous_files(out)
    files, inventory = planned(root)
    expected = {*files, sync.FILE_LIST}
    stale = previous - expected
    targets = {name: checked_target(out, name) for name in expected | stale}
    for name in expected - previous:
        target = targets[name]
        if target.exists() or target.is_symlink():
            raise ValueError(f'Refusing to overwrite an unrelated file: {target}')
    # Record ownership before copying new paths. Keep stale paths in this inventory
    # until cleanup succeeds, so the next build can finish it after an interruption.
    if expected != previous:
        pending = {'building': 'Silly Teyvat', 'files': sorted((previous | expected) - {sync.FILE_LIST})}
        write_file(targets[sync.FILE_LIST], lambda stream: stream.write(json.dumps(pending).encode()))
    written = 0
    for name, path in files.items():
        target = targets[name]
        if target.is_file() and not target.is_symlink() and data.digest(target) == data.digest(path):
            continue
        with path.open('rb') as source:
            write_file(target, lambda stream: shutil.copyfileobj(source, stream))
        written += 1
    removed = []
    for name in sorted(stale):
        path = targets[name]
        if path.exists() or path.is_symlink():
            path.unlink()
            removed.append(name)
        for parent in path.parents:
            if parent == out or parent.exists() and any(parent.iterdir()):
                break
            if parent.is_dir():
                parent.rmdir()
    write_file(targets[sync.FILE_LIST], lambda stream: stream.write(inventory))
    return len(expected), written, len(removed), expected | stale


def commit(out, files):
    version = json.loads((out / 'manifest.json').read_text())['version']
    if not (out / '.git').exists():
        subprocess.run(['git', 'init', '-q', '-b', 'main'], cwd=out, check=True)
    tracked = set(subprocess.check_output(['git', 'ls-files', '-z'], cwd=out).decode().split('\0'))
    # An earlier build may already have removed paths from disk and from the working inventory.
    # The committed inventory still identifies those deletions without picking up unrelated ones.
    head = subprocess.run(['git', 'show', f'HEAD:{sync.FILE_LIST}'], cwd=out, capture_output=True)
    if head.returncode == 0:
        deleted = set()
        for name in inventory_files(json.loads(head.stdout)) - files:
            path = out / name
            if not path.exists() and not path.is_symlink():
                deleted.add(name)
        files = files | deleted
    paths = files & (tracked | {name for name in files if (out / name).is_file()})
    path_options = ['--pathspec-from-file=-', '--pathspec-file-nul']
    def path_input(names):
        return b''.join(os.fsencode(name) + b'\0' for name in sorted(names))
    if paths:
        subprocess.run(['git', '--literal-pathspecs', 'add', '-A', *path_options], cwd=out, input=path_input(paths), check=True)
    staged = set(subprocess.check_output(['git', 'diff', '--cached', '--name-only', '-z', '--no-renames'], cwd=out).decode().split('\0'))
    changed = files & staged
    if not changed:
        print('Nothing changed; no commit made.')
        return
    subprocess.run(['git', '--literal-pathspecs', 'commit', '--only', '-q', '-m', f'Silly Teyvat {version}', *path_options], cwd=out, input=path_input(changed), check=True)
    print(f'Committed Silly Teyvat {version} in {out}. Push it to publish the update.')


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--out', type=Path, default=data.REPO.parent / 'silly-teyvat-dist')
    parser.add_argument('--data-root')
    parser.add_argument('--commit', action='store_true', help='commit the result as "Silly Teyvat <version>"')
    args = parser.parse_args()
    out = args.out.expanduser().resolve()
    total, written, removed, files = build(out, data.data_root(args.data_root))
    print(f'{out}: {total} files, {written} written, {removed} removed.')
    if args.commit:
        commit(out, files)


if __name__ == '__main__':
    try:
        main()
    except ValueError as error:
        raise SystemExit(error)
