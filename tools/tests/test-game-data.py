#!/usr/bin/env python3
"""Regression checks for data loss protection, relocation and deployment."""
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('game_data', Path(__file__).resolve().parent.parent / 'game-data.py')
data = importlib.util.module_from_spec(spec)
spec.loader.exec_module(data)


class ExternalDataTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name)
        self.repo = self.base / 'repo'
        self.repo.mkdir()
        self.pack = self.base / 'pack'
        self.name = 'extension/genshin-dialogue-ui/assets/test.png'
        self.media = self.repo / self.name
        self.media.parent.mkdir(parents=True)
        self.media.write_bytes(b'original-image')
        self.old_repo, self.old_manifest = data.REPO, data.MANIFEST
        data.REPO, data.MANIFEST = self.repo, self.repo / 'game-data.json'
        self.addCleanup(self.restore)

    def restore(self):
        data.REPO, data.MANIFEST = self.old_repo, self.old_manifest

    def test_round_trip_and_relocation(self):
        data.migrate(self.pack)
        files = data.entries()
        self.assertTrue(self.media.is_symlink())
        self.assertEqual(self.media.read_bytes(), b'original-image')
        moved = self.base / 'new-pack'
        self.pack.rename(moved)
        self.assertFalse(self.media.exists())
        data.link(moved, files, self.repo)
        self.assertEqual(self.media.read_bytes(), b'original-image')
        self.assertEqual(data.link(moved, files, self.repo), 0)

    def test_corrupt_pack_changes_nothing(self):
        data.migrate(self.pack)
        self.media.unlink()
        (self.pack / self.name).write_bytes(b'corrupt')
        with self.assertRaisesRegex(ValueError, 'Content mismatch'):
            data.link(self.pack, data.entries(), self.repo)
        self.assertFalse(self.media.is_symlink())

    def test_conflicting_local_media_is_preserved(self):
        data.migrate(self.pack)
        self.media.unlink()
        self.media.write_bytes(b'new-local-art')
        with self.assertRaisesRegex(ValueError, 'Refusing to replace'):
            data.link(self.pack, data.entries(), self.repo)
        self.assertEqual(self.media.read_bytes(), b'new-local-art')
        with self.assertRaisesRegex(ValueError, 'Different data already exists'):
            data.migrate(self.pack)
        self.assertEqual((self.pack / self.name).read_bytes(), b'original-image')

    def test_missing_pack_and_path_traversal(self):
        with self.assertRaisesRegex(ValueError, 'Missing'):
            data.validate(self.pack, {self.name: {'bytes': 1, 'sha256': ''}})
        with self.assertRaisesRegex(ValueError, 'Unsafe data path'):
            data.source(self.pack, '../outside')
        with self.assertRaisesRegex(ValueError, 'outside the repository'):
            data.migrate(self.repo / 'data')

    def test_only_and_dry_run_leave_other_work_alone(self):
        wip = self.repo / 'art/sprites/run-1/Klee/happy.png'
        wip.parent.mkdir(parents=True)
        wip.write_bytes(b'work-in-progress')
        data.migrate(self.pack, dry_run=True)
        self.assertFalse(self.media.is_symlink() or wip.is_symlink())
        self.assertFalse(data.MANIFEST.exists())
        data.migrate(self.pack, only=['extension/genshin-dialogue-ui'])
        self.assertTrue(self.media.is_symlink())
        self.assertFalse(wip.is_symlink())
        self.assertEqual(wip.read_bytes(), b'work-in-progress')
        self.assertEqual(list(data.entries()), [self.name])
        # A path stops at a folder boundary: 'art/sprites/run' is not 'art/sprites/run-1'.
        data.migrate(self.pack, only=['art/sprites/run'])
        self.assertFalse(wip.is_symlink())
        data.migrate(self.pack, only=['art/sprites/run-1'])
        self.assertTrue(wip.is_symlink())

    def test_failure_midway_still_records_what_was_moved(self):
        second = self.repo / 'extension/genshin-dialogue-ui/assets/zz-second.png'
        second.write_bytes(b'second-image')
        real, calls = data.shutil.copy2, []

        def flaky(source, target, *args, **kwargs):
            calls.append(source)
            if len(calls) == 2:
                (Path(target)).parent.mkdir(parents=True, exist_ok=True)
                Path(target).write_bytes(b'damaged')
                return target
            return real(source, target, *args, **kwargs)

        data.shutil.copy2 = flaky
        try:
            with self.assertRaisesRegex(ValueError, 'Copy verification failed'):
                data.migrate(self.pack)
        finally:
            data.shutil.copy2 = real
        recorded = data.entries()
        moved = [name for name in (self.name, 'extension/genshin-dialogue-ui/assets/zz-second.png') if (self.repo / name).is_symlink()]
        self.assertEqual(sorted(recorded), sorted(moved), 'every link is in the manifest, and nothing else is')
        self.assertEqual(len(moved), 1)
        self.assertFalse(list(self.repo.glob('*.tmp')), 'no temporary manifest is left behind')
        failed = calls[-1]
        self.assertFalse((self.pack / failed.relative_to(self.repo)).exists())
        self.assertTrue(failed.is_file() and not failed.is_symlink())
        data.migrate(self.pack)
        data.validate(self.pack, data.entries())
        self.assertTrue(second.is_symlink(), 'a retry can migrate the file after a failed copy')

    def test_live_install_uses_external_links(self):
        data.migrate(self.pack)
        tools = self.repo / 'tools'
        tools.mkdir()
        for name in ['game-data.py', 'build-css.py', 'sync-live.py']:
            (tools / name).write_bytes((self.old_repo / 'tools' / name).read_bytes())
        extension = self.repo / 'extension/genshin-dialogue-ui'
        (self.repo / 'LICENSE').write_bytes((self.old_repo / 'LICENSE').read_bytes())
        (extension / 'index.js').write_text('export const test = true;\n')
        (extension / 'paimon-menu.css').write_text('.gi-test {}\n')
        obsolete = extension / 'old-runtime.js'
        obsolete.write_text('// installed by the old sync\n')
        live = self.base / 'live'
        live.mkdir()
        command = ['python3', str(tools / 'sync-live.py'), '--data-root', str(self.pack), '--live', str(live)]
        for protected in ('', str(self.repo), str(self.pack), str(self.base)):
            rejected = subprocess.run(command[:-1] + [protected], capture_output=True)
            self.assertNotEqual(rejected.returncode, 0)
        self.assertFalse((self.repo / 'index.js').exists())
        index = live / 'index.js'
        index.write_text('// independent work\n')
        check = subprocess.run(command, capture_output=True, text=True)
        self.assertIn('Refusing to overwrite or remove locally edited file: index.js', check.stderr)
        self.assertEqual(index.read_text(), '// independent work\n')
        self.assertFalse((live / 'assets').exists())
        index.unlink()
        subprocess.run(command, check=True, capture_output=True)
        self.assertTrue((live / 'assets/test.png').is_symlink())
        self.assertEqual((live / 'index.js').read_text(), 'export const test = true;\n')
        self.assertTrue((live / 'paimon-menu.css').is_file())
        inventory = json.loads((live / 'package-files.json').read_text())['files']
        self.assertIn('index.js', inventory)
        self.assertIn('LICENSE', inventory)
        self.assertEqual((live / 'LICENSE').read_bytes(), (self.repo / 'LICENSE').read_bytes())
        self.assertNotIn('paimon-menu.css', inventory)
        subprocess.run(command + ['--check'], check=True, capture_output=True)
        index.unlink()
        index.symlink_to(extension / 'index.js')
        check = subprocess.run(command + ['--check'], capture_output=True, text=True)
        self.assertIn('Expected a regular source file: index.js', check.stderr)
        index.unlink()
        subprocess.run(command, check=True, capture_output=True)
        new_pack = self.base / 'new-pack'
        data.shutil.copytree(self.pack, new_pack)
        relocated = [*command[:3], str(new_pack), *command[4:]]
        check = subprocess.run(relocated + ['--check'], capture_output=True, text=True)
        self.assertNotEqual(check.returncode, 0)
        self.assertIn('Media points outside the selected data pack: assets/test.png', check.stderr)
        subprocess.run(relocated, check=True, capture_output=True)
        self.assertEqual((live / 'assets/test.png').resolve(), (new_pack / self.name).resolve())
        subprocess.run(relocated + ['--check'], check=True, capture_output=True)

        updated = self.pack / self.name
        updated.write_bytes(b'updated original')
        files = data.entries()
        files[self.name] = {'bytes': updated.stat().st_size, 'sha256': data.digest(updated)}
        data.write_manifest(files)
        subprocess.run(command, check=True, capture_output=True)
        self.assertEqual((live / 'assets/test.png').read_bytes(), b'updated original')
        self.assertEqual((new_pack / self.name).read_bytes(), b'original-image')
        (new_pack / self.name).write_bytes(updated.read_bytes())
        command = relocated
        obsolete.unlink()
        (live / 'local.js').write_text('// independent work\n')
        check = subprocess.run(command + ['--check'], capture_output=True, text=True)
        self.assertIn('Obsolete managed file: old-runtime.js', check.stderr)
        self.assertIn('Untracked live file: local.js', check.stderr)
        (live / 'old-runtime.js').write_text('// live changes\n')
        check = subprocess.run(command, capture_output=True, text=True)
        self.assertIn('Refusing to overwrite or remove locally edited file: old-runtime.js', check.stderr)
        self.assertEqual((live / 'old-runtime.js').read_text(), '// live changes\n')
        (live / 'old-runtime.js').write_text('// installed by the old sync\n')
        subprocess.run(command, check=True, capture_output=True)
        self.assertFalse((live / 'old-runtime.js').exists())
        self.assertEqual((live / 'local.js').read_text(), '// independent work\n')

        self.media.unlink()
        self.media.write_bytes(updated.read_bytes())
        check = subprocess.run(command, capture_output=True, text=True)
        self.assertIn('Link or migrate these media files before building', check.stderr)
        check = subprocess.run(['python3', str(tools / 'game-data.py'), 'check', '--data-root', str(new_pack)],
                               capture_output=True, text=True)
        self.assertIn('Missing or incorrect workspace links', check.stderr)


if __name__ == '__main__':
    unittest.main()
