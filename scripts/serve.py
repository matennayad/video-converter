"""Serves the video to ffmpeg on 127.0.0.1, passing each byte-range request on to Google Drive.

ffmpeg reads only the stretch it needs, and the Drive token stays inside this helper
(it is read from the request that started the run, never from the command line).
For test runs (file_id "selftest") it serves the local test video instead.
Usage: serve.py PORT [LOCAL_TEST_FILE]
"""
import http.server, json, os, shutil, sys, urllib.error, urllib.request

PORT = int(sys.argv[1])
LOCAL = sys.argv[2] if len(sys.argv) > 2 else None
event = json.load(open(os.environ['GITHUB_EVENT_PATH'])).get('client_payload', {})
TOKEN = event.get('token', '')
URL = os.environ.get('SOURCE_URL') or (
    'https://www.googleapis.com/drive/v3/files/%s?alt=media&supportsAllDrives=true' % event.get('file_id', ''))


class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *args):
        pass

    def do_GET(self):
        rng = self.headers.get('Range')
        try:
            if LOCAL:
                self.local(rng)
            else:
                self.remote(rng)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def remote(self, rng):
        req = urllib.request.Request(URL)
        if TOKEN:
            req.add_header('Authorization', 'Bearer ' + TOKEN)
        if rng:
            req.add_header('Range', rng)
        try:
            resp = urllib.request.urlopen(req, timeout=60)
        except urllib.error.HTTPError as e:
            resp = e
        self.send_response(resp.status if hasattr(resp, 'status') else resp.code)
        for h in ('Content-Length', 'Content-Range', 'Content-Type'):
            if resp.headers.get(h):
                self.send_header(h, resp.headers[h])
        self.send_header('Accept-Ranges', 'bytes')
        self.end_headers()
        shutil.copyfileobj(resp, self.wfile, 1 << 20)

    def local(self, rng):
        size = os.path.getsize(LOCAL)
        start, end = 0, size - 1
        if rng and rng.startswith('bytes='):
            a, _, b = rng[6:].partition('-')
            start = int(a) if a else size - int(b)
            end = min(int(b), size - 1) if a and b else size - 1
            if start >= size:
                self.send_response(416)
                self.send_header('Content-Range', 'bytes */%d' % size)
                self.send_header('Content-Length', '0')
                self.end_headers()
                return
            self.send_response(206)
            self.send_header('Content-Range', 'bytes %d-%d/%d' % (start, end, size))
        else:
            self.send_response(200)
        self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Content-Type', 'video/mp4')
        self.send_header('Content-Length', str(end - start + 1))
        self.end_headers()
        with open(LOCAL, 'rb') as f:
            f.seek(start)
            left = end - start + 1
            while left > 0:
                chunk = f.read(min(1 << 20, left))
                if not chunk:
                    break
                self.wfile.write(chunk)
                left -= len(chunk)


http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
