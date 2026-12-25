"""Packaged XBot V4 End-to-End Vertical Journey Verifier (Real Process Restart)."""
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile
import threading


class TestWebHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        return

    def do_GET(self):
        if self.path == '/page1':
            body = b'<!doctype html><html><head><title>XBot Controlled Page One</title></head><body><h1>Page One</h1><p>XBot runs a local-first workspace with partitioned XBrowser storage.</p></body></html>'
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.end_headers()
            self.wfile.write(body)
        elif self.path == '/page2':
            body = b'<!doctype html><html><head><title>XBot Controlled Page Two</title></head><body><h1>Page Two</h1><p>Independent research sources are captured with SHA-256 content digests.</p></body></html>'
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.end_headers()
            self.wfile.write(body)
        elif self.path == '/private-page':
            body = b'<!doctype html><html><head><title>Ephemeral Private Test Page</title></head><body><h1>Private Session</h1><p>Private tabs leave zero history or cookie residue.</p></body></html>'
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.end_headers()
            self.wfile.write(body)
        elif self.path == '/download':
            data = b'XBot Quarantined Sample Download Payload v4\n'
            self.send_response(200)
            self.send_header('Content-Type', 'application/octet-stream')
            self.send_header('Content-Disposition', 'attachment; filename="xbot-sample.txt"')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        else:
            self.send_response(404)
            self.end_headers()


def main():
    folder = Path(sys.argv[1]).resolve(strict=True)
    exe = folder / 'XBot.exe'
    if not exe.exists():
        exe = folder / 'ZeBot.exe'
    if not exe.exists():
        raise ValueError(f'Missing executable in {folder}')

    server = HTTPServer(('127.0.0.1', 0), TestWebHandler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    token = secrets.token_hex(16)
    temp = Path(tempfile.gettempdir()).resolve()
    evidence = temp / ('ze-chat-' + token)
    evidence.mkdir()
    env = dict(
        os.environ,
        ZEBOT_CHAT_TEST=token,
        XBOT_TEST_WEB_URL=f'http://127.0.0.1:{port}',
        TEMP=str(temp),
        TMP=str(temp),
        APPDATA=str(evidence),
        LOCALAPPDATA=str(evidence),
    )
    for key in ('NODE_OPTIONS', 'NODE_PATH', 'ELECTRON_RUN_AS_NODE', 'ZEBOT_REPORT_NODE'):
        env.pop(key, None)

    try:
        for phase in ('part1', 'part2'):
            args = [str(exe), '--v4-smoke', f'--v4-phase={phase}']
            with (evidence / f'v4-{phase}.log').open('wb') as log:
                run = subprocess.run(
                    args,
                    env=env,
                    cwd=str(evidence),
                    timeout=900,
                    stdout=log,
                    stderr=subprocess.STDOUT,
                    creationflags=subprocess.CREATE_NO_WINDOW,
                )
            receipt = evidence / f'v4-{phase}.json'
            if run.returncode or not receipt.exists():
                tail = (evidence / f'v4-{phase}.log').read_text(encoding='utf-8', errors='replace')[-2000:]
                raise ValueError(f'Failed {phase} (code {run.returncode}) in {evidence}: {tail}')
            data = json.loads(receipt.read_text(encoding='utf-8'))
            print(f'Phase {phase} completed={data["completed"]} evidence={evidence}', flush=True)
            if not data['completed']:
                raise ValueError(f'Journey assertion failed in {phase}: {json.dumps(data["journeys"], indent=2)}')
    finally:
        server.shutdown()

    print('V4_PACKAGED_JOURNEYS_OK', str(evidence), flush=True)


if __name__ == '__main__':
    main()
