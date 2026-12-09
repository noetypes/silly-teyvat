#!/usr/bin/env python3
"""Install source plus external media links without changing native user data."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
from tempfile import NamedTemporaryFile, TemporaryDirectory

def load_module(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(f'{name}.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


data = load_module('game-data')
BUILD_ONLY = set(load_module('build-css').LAYERS)
PREFIX = 'extension/genshin-dialogue-ui/'
PREVIEW_PREFIX = 'tools/preview/'
FILE_LIST = 'package-files.json'
LIVE_LIST = '.silly-teyvat-sync.json'
BUILT_IN_SETS = {'Official Art', 'Chibi'}


def file_list(names):
    """The browser cannot list a folder, so the extension export reads this inventory."""
    return json.dumps({'files': sorted(names)}, indent=1).encode() + b'\n'

def source_files(prefix):
    source = data.REPO / prefix
    files = {}
    loose_media = []
    for path in source.rglob('*'):
        if not path.is_file() or path.is_symlink() or path.name == '.DS_Store' or '__pycache__' in path.parts:
            continue
        if path.suffix.lower() in data.MEDIA_SUFFIXES:
            loose_media.append(path.relative_to(data.REPO).as_posix())
        else:
            files[path.relative_to(source).as_posix()] = path
    if loose_media:
        raise ValueError('Link or migrate these media files before building:\n' + '\n'.join(sorted(loose_media)))
    return files


def extension_files():
    return {**source_files(PREFIX), 'LICENSE': data.REPO / 'LICENSE'}


def live_target(destination, name):
    if '\\' in name or '\0' in name or any(part in ('', '.', '..', '.git') for part in name.split('/')):
        raise ValueError(f'Invalid path in the live inventory: {name!r}')
    target = destination / name
    for parent in target.parents:
        if parent == destination:
            break
        if parent.is_symlink() or parent.exists() and not parent.is_dir():
            raise ValueError(f'Cannot write through {parent}.')
    return target


def previous_install(destination):
    path = destination / LIVE_LIST
    if path.is_symlink():
        raise ValueError(f'Expected a regular sync inventory at {path}.')
    if not path.exists():
        return {}
    state = json.loads(path.read_text())
    if state.get('version') != 1 or not isinstance(state.get('files'), dict):
        raise ValueError(f'Unrecognized sync inventory at {path}.')
    return state['files']


def unchanged(path, info):
    if path.is_symlink() and 'link' in info:
        return os.readlink(path) == info['link']
    return path.is_file() and not path.is_symlink() and data.digest(path) == info['sha256']


def write_inventory(path, content):
    with NamedTemporaryFile(dir=path.parent, delete=False) as stream:
        temporary = Path(stream.name)
        try:
            stream.write(content)
            stream.close()
            temporary.chmod(0o644)
            os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)


def unregistered_sets(destination):
    """Sprite folders placed on disk but in no setting: neither the game nor an export can see them."""
    user = destination.parent.parent
    settings, characters = user / 'settings.json', user / 'characters'
    if not settings.is_file() or not characters.is_dir():
        return []
    extensions = json.loads(settings.read_text())['extension_settings']
    prefs = extensions.get('genshin_dialogue_ui') or {}
    sets = [outfit.get('folder') for outfits in (prefs.get('outfits') or {}).values() for outfit in outfits]
    sets += [item.get('path') for item in extensions.get('expressionOverrides') or []]
    sets += [sprite.get('folder') for sprite in (prefs.get('personaSprites') or {}).values()]
    return sorted(f'{path.parent.name}/{path.name}' for path in characters.glob('*/*')
                  if path.is_dir() and path.name not in BUILT_IN_SETS and any(path.iterdir())
                  and f'{path.parent.name}/{path.name}' not in sets)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--data-root')
    parser.add_argument('--live', required=True)
    args = parser.parse_args()
    root = data.data_root(args.data_root)
    if not args.live.strip():
        raise ValueError('Choose a live extension or preview directory.')
    destination = Path(args.live).expanduser().resolve()
    for protected in (data.REPO, root):
        if destination == protected or protected in destination.parents or destination in protected.parents:
            raise ValueError(f'The live extension folder must be separate from {protected}.')
    if not destination.is_dir():
        raise ValueError(f'Live extension not found: {destination}')
    files = data.entries()
    data.validate(root, files)
    code = extension_files()
    runtime_media = {name: info for name, info in files.items() if name.startswith(PREFIX)}
    shipped_code = [name for name in code if name not in BUILD_ONLY]
    inventory = file_list([*shipped_code, *(name[len(PREFIX):] for name in runtime_media)])
    preview_media = {name: info for name, info in files.items() if name.startswith(PREVIEW_PREFIX)}
    code.update(source_files(PREVIEW_PREFIX))
    expected = {name: {'sha256': data.digest(path)} for name, path in code.items()}
    for prefix, media in ((PREFIX, runtime_media), (PREVIEW_PREFIX, preview_media)):
        expected.update({name[len(prefix):]: {'sha256': info['sha256'], 'link': str(data.source(root, name))}
                         for name, info in media.items()})
    expected[FILE_LIST] = {'sha256': hashlib.sha256(inventory).hexdigest()}
    previous = previous_install(destination)
    targets = {name: live_target(destination, name) for name in expected.keys() | previous.keys()}
    stale = [name for name in previous.keys() - expected.keys()
             if targets[name].exists() or targets[name].is_symlink()]
    obsolete = sorted(name for name in stale if unchanged(targets[name], previous[name]))
    edited = sorted(set(stale) - set(obsolete))
    if args.check:
        differences = [f'Obsolete managed file: {name}' for name in obsolete]
        differences.extend(f'Locally edited obsolete file: {name}' for name in edited)
        for name, info in expected.items():
            path = targets[name]
            if not path.is_file() or data.digest(path) != info['sha256']:
                differences.append(f'Missing or different: {name}')
            elif 'link' in info and (not path.is_symlink() or path.resolve() != Path(info['link']).resolve()):
                differences.append(f'Media points outside the selected data pack: {name}')
            elif 'link' not in info and path.is_symlink():
                differences.append(f'Expected a regular source file: {name}')
        for path in destination.rglob('*'):
            name = path.relative_to(destination).as_posix()
            if ((path.is_file() or path.is_symlink()) and path.name != '.DS_Store'
                    and name != LIVE_LIST and name not in targets):
                differences.append(f'Untracked live file: {name}')
        if differences:
            raise ValueError('\n'.join(differences))
        print('Live source and external media match the repository.')
        return
    for name in expected:
        path = targets[name]
        if ((path.exists() or path.is_symlink()) and not unchanged(path, expected[name])
                and (name not in previous or not unchanged(path, previous[name]))):
            edited.append(name)
    if edited:
        raise ValueError('\n'.join(f'Refusing to overwrite or remove locally edited file: {name}' for name in sorted(edited)))
    # Check for conflicting live media before installing any code.
    previous_links = {name: info['link'] for name, info in previous.items() if 'link' in info}
    data.link(root, runtime_media, destination, PREFIX, previous_links=previous_links)
    data.link(root, preview_media, destination, PREVIEW_PREFIX, previous_links=previous_links)
    for name, path in code.items():
        target = targets[name]
        if unchanged(target, expected[name]):
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=target.parent) as temporary:
            copy = Path(temporary) / target.name
            shutil.copy2(path, copy)
            copy.replace(target)
    write_inventory(destination / FILE_LIST, inventory)
    for name in obsolete:
        targets[name].unlink(missing_ok=True)
    write_inventory(destination / LIVE_LIST, json.dumps({'version': 1, 'files': expected}, indent=1, sort_keys=True).encode() + b'\n')
    print(f'Installed {len(code)} source files and linked {len(runtime_media) + len(preview_media)} media files from {root} to {destination}. Removed {len(obsolete)} obsolete files.')
    for folder in unregistered_sets(destination):
        print(f'Warning: {folder} is not a registered sprite set. Add it in Character Customization to play and export it.')


if __name__ == '__main__':
    main()
