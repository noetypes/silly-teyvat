#!/usr/bin/env python3
"""Serve a staged Silly Teyvat preview on localhost."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class PreviewServer(ThreadingHTTPServer):
    # Chromium can request many independent modules and images before the server
    # accepts its next connection. The standard server's small queue can drop them.
    request_queue_size = 256


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--directory', type=Path, required=True)
    parser.add_argument('--port', type=int, default=8765)
    args = parser.parse_args()
    if not (args.directory / 'preview.html').is_file():
        parser.error('stage the preview in this directory with tools/sync-live.py first')
    handler = partial(SimpleHTTPRequestHandler, directory=args.directory)
    with PreviewServer(('127.0.0.1', args.port), handler) as server:
        print(f'Silly Teyvat preview at http://127.0.0.1:{server.server_port}/preview.html', flush=True)
        server.serve_forever()


if __name__ == '__main__':
    main()
