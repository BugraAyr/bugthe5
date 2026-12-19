#!/usr/bin/env python3
"""
Lightweight local server for Letterboxd Stats Studio.
Serves static files from this directory AND provides /api/rss?username=<user>
to fetch a public Letterboxd RSS feed without browser CORS restrictions.
"""
import html
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
LBXD_NS = {"letterboxd": "https://letterboxd.com"}


def parse_rss(xml_bytes):
    root = ET.fromstring(xml_bytes)
    channel = root.find("channel")
    if channel is None:
        return []
    items = []
    for item in channel.findall("item"):
        film_title = item.findtext("letterboxd:filmTitle", default="", namespaces=LBXD_NS)
        film_year_txt = item.findtext("letterboxd:filmYear", default="", namespaces=LBXD_NS)
        watched_date = item.findtext("letterboxd:watchedDate", default="", namespaces=LBXD_NS)
        rating_txt = item.findtext("letterboxd:memberRating", default="", namespaces=LBXD_NS)
        rewatch_txt = item.findtext("letterboxd:rewatch", default="", namespaces=LBXD_NS)
        link = (item.findtext("link") or "").strip()
        pub_date = (item.findtext("pubDate") or "").strip()
        description = item.findtext("description") or ""

        if not film_title:
            # Skip non-film list items in RSS
            continue

        year = int(film_year_txt) if film_year_txt.isdigit() else None
        try:
            rating = float(rating_txt) if rating_txt else None
        except ValueError:
            rating = None

        logged_date = ""
        if pub_date:
            try:
                logged_date = parsedate_to_datetime(pub_date).strftime("%Y-%m-%d")
            except Exception:
                logged_date = watched_date

        # Strip HTML tags from description to detect if a review exists
        clean_desc = html.unescape(re.sub(r"<[^>]+>", " ", description))
        clean_desc = re.sub(r"\s+", " ", clean_desc).strip()
        has_review = bool(clean_desc and not clean_desc.lower().startswith("watched on "))

        # Extract poster URL if present inside <img src="...">
        poster_match = re.search(r'<img[^>]+src="([^"]+)"', description)
        poster = poster_match.group(1) if poster_match else None

        items.append({
            "name": film_title.strip(),
            "year": year,
            "date": watched_date or logged_date,
            "loggedDate": logged_date or watched_date,
            "rating": rating,
            "rewatch": rewatch_txt.lower() == "yes",
            "uri": link,
            "reviewed": has_review,
            "poster": poster,
            "tags": [],
            "liked": False,
        })
    return items


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BASE_DIR), **kwargs)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/rss":
            self.handle_rss(parsed.query)
            return
        if parsed.path == "/api/health":
            self.send_json(200, {"ok": True})
            return
        super().do_GET()

    def handle_rss(self, query_str):
        qs = urllib.parse.parse_qs(query_str)
        username = (qs.get("username", [""])[0] or "").strip().lstrip("@")
        if not re.match(r"^[A-Za-z0-9_-]{1,40}$", username):
            self.send_json(400, {"error": "Invalid Letterboxd username."})
            return

        url = f"https://letterboxd.com/{urllib.parse.quote(username)}/rss/"
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "LetterboxdStatsStudio/1.0 (+http://127.0.0.1:8080)",
                "Accept": "application/rss+xml, application/xml, text/xml",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = resp.read()
            items = parse_rss(data)
            self.send_json(200, {"username": username, "count": len(items), "items": items})
        except urllib.error.HTTPError as e:
            self.send_json(e.code, {"error": f"Letterboxd returned HTTP {e.code} for @{username}."})
        except Exception as e:
            self.send_json(502, {"error": f"Could not fetch RSS feed: {e}"})

    def send_json(self, code, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"Letterboxd Stats Studio running at http://127.0.0.1:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
