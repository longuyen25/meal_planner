#!/usr/bin/env python3
"""
Meal Planner — local web app.

A zero-dependency Python standard-library web server. It serves the web UI
(static/) and a tiny JSON API backed by real files on disk under data/:

  GET  /api/recipes   -> the owned recipe library (data/recipes.json)
  GET  /api/state     -> { dislikes: [...], savedWeek: <week|null> }
  POST /api/state     -> overwrite data/state.json with the posted JSON

All planning logic lives in the browser (static/js/). This server only serves
files and persists state, so learned dislikes survive across sessions and
restarts independent of the browser.

Run:  python app.py   (then it opens http://localhost:8765 in your browser)
"""

import json
import os
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(ROOT, "static")
DATA_DIR = os.path.join(ROOT, "data")
RECIPES_PATH = os.path.join(DATA_DIR, "recipes.json")
STATE_PATH = os.path.join(DATA_DIR, "state.json")
DISCOVER_PATH = os.path.join(DATA_DIR, "discover.json")

PORT = int(os.environ.get("MEAL_PLANNER_PORT", "8765"))

DEFAULT_STATE = {"dislikes": [], "savedWeek": None}

CONTENT_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
}


def read_json(path, default):
    try:
        with open(path, "r", encoding="utf-8") as fh:
            return json.load(fh)
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def write_json(path, payload):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, indent=2)
    os.replace(tmp, path)  # atomic-ish replace so a crash never corrupts state


class Handler(BaseHTTPRequestHandler):
    # quieter logging
    def log_message(self, fmt, *args):
        pass

    def _send_json(self, payload, status=200):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _serve_static(self, rel_path):
        if rel_path in ("", "/"):
            rel_path = "index.html"
        rel_path = rel_path.lstrip("/")
        full = os.path.normpath(os.path.join(STATIC_DIR, rel_path))
        # prevent path traversal outside static/
        if not full.startswith(STATIC_DIR):
            self.send_error(403)
            return
        if not os.path.isfile(full):
            self.send_error(404)
            return
        ext = os.path.splitext(full)[1].lower()
        ctype = CONTENT_TYPES.get(ext, "application/octet-stream")
        with open(full, "rb") as fh:
            body = fh.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/recipes":
            self._send_json(read_json(RECIPES_PATH, []))
        elif path == "/api/discover":
            self._send_json(read_json(DISCOVER_PATH, []))
        elif path == "/api/state":
            self._send_json(read_json(STATE_PATH, DEFAULT_STATE))
        else:
            self._serve_static(path)

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        if path != "/api/state":
            self.send_error(404)
            return
        length = int(self.headers.get("Content-Length", 0))
        raw = self.rfile.read(length) if length else b"{}"
        try:
            payload = json.loads(raw.decode("utf-8"))
        except json.JSONDecodeError:
            self._send_json({"error": "invalid JSON"}, status=400)
            return
        # keep only the fields we own
        state = {
            "dislikes": list(payload.get("dislikes", [])),
            "savedWeek": payload.get("savedWeek", None),
        }
        write_json(STATE_PATH, state)
        self._send_json({"ok": True})


def main():
    os.makedirs(DATA_DIR, exist_ok=True)
    if not os.path.exists(STATE_PATH):
        write_json(STATE_PATH, DEFAULT_STATE)

    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    url = f"http://localhost:{PORT}"
    print(f"\n  Meal Planner running at  {url}")
    print("  Press Ctrl+C to stop.\n")
    # open the browser shortly after the server starts listening
    threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n  Stopped.")
        server.shutdown()


if __name__ == "__main__":
    main()
