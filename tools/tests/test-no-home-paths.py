#!/usr/bin/env python3
"""Fail if a file in the repository names a path in someone's home folder.

The source repository is public, so an absolute path such as /Users/<name>/... leaks the
developer's account name and folder layout. Write paths inside the repository relative to its
root (art/sprites/...), sibling folders such as the data pack as ../silly-teyvat-data/..., and
anything else under the home folder as ~/... (Path.home() or os.path.expanduser in scripts).
Tracked and untracked files are checked; ignored files (media links, work/) are not.
"""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
PATTERN = r'/Users/[A-Za-z0-9._-]+/|/home/[a-z_][a-z0-9_-]*/|[A-Za-z]:\\\\?Users\\\\?[A-Za-z0-9._-]+'
result = subprocess.run(['git', 'grep', '--untracked', '-I', '-n', '-E', PATTERN, '--', '.',
                         ':!tools/tests/test-no-home-paths.py'],
                        cwd=ROOT, capture_output=True, text=True)
if result.returncode == 0:
    lines = result.stdout.splitlines()
    for line in lines[:20]:
        print(line[:200])
    print(f'{len(lines)} line(s) name a home folder; use a repository-relative, ../ or ~/ path instead.')
    sys.exit(1)
if result.returncode != 1:
    print(result.stderr)
    sys.exit(result.returncode)
print('No home-folder paths in the repository.')
