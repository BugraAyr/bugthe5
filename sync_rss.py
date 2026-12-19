#!/usr/bin/env python3
"""
Fetches the latest public Letterboxd RSS entries for a username and merges
any newly logged films into assets/initial-data.json (used by GitHub Actions).
"""
import json
import sys
import urllib.request
from pathlib import Path

from server import parse_rss

BASE_DIR = Path(__file__).resolve().parent
DATA_PATH = BASE_DIR / "assets" / "initial-data.json"


def film_key(name, year):
    return f"{(name or '').lower().strip()}__{year or ''}"


def main():
    username = sys.argv[1] if len(sys.argv) > 1 else "Bugthe"
    url = f"https://letterboxd.com/{username}/rss/"
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "LetterboxdStatsStudio/1.0 (+https://github.com)",
            "Accept": "application/rss+xml, application/xml, text/xml",
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        items = parse_rss(resp.read())

    dataset = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    existing = {
        f"{film_key(d.get('name'), d.get('year'))}__{d.get('date')}"
        for d in dataset.get("diary", [])
    }
    watched_keys = {
        film_key(w.get("name"), w.get("year"))
        for w in dataset.get("watched", [])
    }

    added = 0
    for item in items:
        k = film_key(item.get("name"), item.get("year"))
        ek = f"{k}__{item.get('date')}"
        if ek not in existing:
            dataset["diary"].append({
                "name": item["name"],
                "year": item["year"],
                "uri": item.get("uri", ""),
                "date": item["date"],
                "loggedDate": item.get("loggedDate", item["date"]),
                "rating": item.get("rating"),
                "rewatch": bool(item.get("rewatch")),
                "tags": [],
                "liked": False,
                "reviewed": bool(item.get("reviewed")),
            })
            existing.add(ek)
            added += 1
        if k not in watched_keys:
            dataset["watched"].append({
                "name": item["name"],
                "year": item["year"],
                "uri": item.get("uri", ""),
                "date": item["date"],
                "rating": item.get("rating"),
            })
            watched_keys.add(k)

    if added > 0:
        dataset["diary"].sort(key=lambda d: d.get("date", ""))
        DATA_PATH.write_text(json.dumps(dataset, ensure_ascii=False), encoding="utf-8")
        print(f"Added {added} new diary entries from @{username}.")
    else:
        print(f"No new entries for @{username}.")


if __name__ == "__main__":
    main()
