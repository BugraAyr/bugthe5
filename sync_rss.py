#!/usr/bin/env python3
"""
Fetches the latest public Letterboxd RSS entries for a username and merges
any newly logged films into assets/initial-data.json (used by GitHub Actions).
If TMDB_API_KEY is present in the environment, also enriches missing films
into assets/tmdb-cache.json so every visitor sees posters, directors, cast,
genres, countries, languages, runtimes, and TMDB crowd scores automatically.
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from server import parse_rss

BASE_DIR = Path(__file__).resolve().parent
DATA_PATH = BASE_DIR / "assets" / "initial-data.json"
TMDB_CACHE_PATH = BASE_DIR / "assets" / "tmdb-cache.json"


def film_key(name, year):
    return f"{(name or '').lower().strip()}__{year or ''}"


def fetch_tags(uri):
    """Letterboxd RSS has no tags, so read them from the public diary entry page."""
    if not uri:
        return None
    try:
        req = urllib.request.Request(uri, headers={"User-Agent": "Mozilla/5.0 (LetterboxdStatsStudio)"})
        with urllib.request.urlopen(req, timeout=20) as resp:
            page = resp.read().decode("utf-8", errors="replace")
        tags = []
        for t in re.findall(r'href="/[^/"]+/tag/([^/"]+)/', page):
            t = urllib.parse.unquote(t)
            if t not in tags:
                tags.append(t)
        return tags
    except Exception as e:
        print(f"WARN: tag fetch failed for {uri}: {e}", file=sys.stderr)
        return None


def fetch_json(url):
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "LetterboxdStatsStudio/1.0 (+https://github.com)",
            "Accept": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def sync_tmdb(dataset, api_key, max_new=500):
    cache = {}
    if TMDB_CACHE_PATH.exists():
        try:
            cache = json.loads(TMDB_CACHE_PATH.read_text(encoding="utf-8"))
        except Exception:
            cache = {}

    unique = {}
    for src in (dataset.get("diary", []), dataset.get("watched", [])):
        for entry in src:
            name = (entry.get("name") or "").strip()
            year = entry.get("year")
            if not name:
                continue
            k = film_key(name, year)
            if k not in unique and k not in cache:
                unique[k] = (name, year)

    pending = list(unique.items())[:max_new]
    if not pending:
        print("TMDB cache is already up to date.")
        return 0

    print(f"Enriching {len(pending)} films with TMDB (of {len(unique)} remaining)…")
    enriched = 0
    for idx, (k, (name, year)) in enumerate(pending, 1):
        try:
            q = urllib.parse.quote(name)
            y_param = f"&year={year}" if year else ""
            search = fetch_json(
                f"https://api.themoviedb.org/3/search/movie?api_key={api_key}&query={q}{y_param}"
            )
            results = search.get("results") or []
            if results:
                movie_id = results[0]["id"]
                dj = fetch_json(
                    f"https://api.themoviedb.org/3/movie/{movie_id}?api_key={api_key}&append_to_response=credits"
                )
                credits = dj.get("credits") or {}
                directors = [
                    c.get("name") for c in (credits.get("crew") or []) if c.get("job") == "Director" and c.get("name")
                ]
                cast = [c.get("name") for c in (credits.get("cast") or [])[:6] if c.get("name")]
                vote = dj.get("vote_average")
                poster_path = dj.get("poster_path")
                cache[k] = {
                    "id": movie_id,
                    "runtime": dj.get("runtime") or None,
                    "directors": directors,
                    "cast": cast,
                    "genres": [g.get("name") for g in (dj.get("genres") or []) if g.get("name")],
                    "countries": [c.get("name") for c in (dj.get("production_countries") or []) if c.get("name")],
                    "languages": [
                        l.get("english_name") or l.get("name")
                        for l in (dj.get("spoken_languages") or [])
                        if l.get("english_name") or l.get("name")
                    ],
                    "studios": [s.get("name") for s in (dj.get("production_companies") or [])[:3] if s.get("name")],
                    "voteAverage": round(vote, 1) if isinstance(vote, (int, float)) and vote > 0 else None,
                    "poster": f"https://image.tmdb.org/t/p/w342{poster_path}" if poster_path else None,
                }
            else:
                cache[k] = {"notFound": True}
            enriched += 1
        except urllib.error.HTTPError as e:
            if e.code == 401:
                print("ERROR: Invalid TMDB_API_KEY (HTTP 401).", file=sys.stderr)
                break
            cache[k] = {"error": True}
        except Exception as e:
            print(f"WARN: TMDB failed for {name}: {e}", file=sys.stderr)
            cache[k] = {"error": True}

        if idx % 25 == 0:
            TMDB_CACHE_PATH.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
        time.sleep(0.1)

    TMDB_CACHE_PATH.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
    print(f"TMDB cache saved ({enriched} processed this run, {len(cache)} total cached).")
    return enriched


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
        f"{film_key(d.get('name'), d.get('year'))}__{d.get('date')}": d
        for d in dataset.get("diary", [])
    }
    watched_keys = {
        film_key(w.get("name"), w.get("year"))
        for w in dataset.get("watched", [])
    }

    added = 0
    tagged = 0
    for item in items:
        k = film_key(item.get("name"), item.get("year"))
        ek = f"{k}__{item.get('date')}"
        if ek not in existing:
            entry = {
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
            }
            dataset["diary"].append(entry)
            existing[ek] = entry
            added += 1
        entry = existing[ek]
        if not entry.get("tags") and not entry.get("tagsChecked"):
            tags = fetch_tags(item.get("uri") or entry.get("uri"))
            if tags is not None:
                entry["tags"] = tags
                entry["tagsChecked"] = True
                tagged += 1
            time.sleep(0.5)
        if k not in watched_keys:
            dataset["watched"].append({
                "name": item["name"],
                "year": item["year"],
                "uri": item.get("uri", ""),
                "date": item["date"],
                "rating": item.get("rating"),
            })
            watched_keys.add(k)

    if added > 0 or tagged > 0:
        dataset["diary"].sort(key=lambda d: d.get("date", ""))
        dataset["lastSync"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        DATA_PATH.write_text(json.dumps(dataset, ensure_ascii=False), encoding="utf-8")
        print(f"Added {added} new diary entries, fetched tags for {tagged} from @{username}.")
    else:
        print(f"No new entries for @{username}.")

    api_key = os.environ.get("TMDB_API_KEY", "").strip()
    if api_key:
        max_new = int(os.environ.get("TMDB_MAX_NEW", "500"))
        sync_tmdb(dataset, api_key, max_new=max_new)
    else:
        print("TMDB_API_KEY not set — skipping automatic TMDB enrichment.")


if __name__ == "__main__":
    main()
