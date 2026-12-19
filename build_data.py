#!/usr/bin/env python3
"""
Converts a Letterboxd export .zip into assets/initial-data.json
so the dashboard loads your complete real history immediately.
Usage: python build_data.py <path-to-letterboxd-export.zip>
"""
import csv
import io
import json
import sys
import zipfile
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
OUT_PATH = BASE_DIR / "assets" / "initial-data.json"


def film_key(name, year):
    return f"{(name or '').lower().strip()}__{year or ''}"


def read_csv_from_zip(zf, member):
    if member not in zf.namelist():
        return []
    raw = zf.read(member).decode("utf-8-sig", errors="replace")
    return list(csv.DictReader(io.StringIO(raw)))


def parse_list_csv(zf, member):
    raw = zf.read(member).decode("utf-8-sig", errors="replace")
    lines = raw.splitlines()
    title = Path(member).stem.replace("-", " ").replace("_", " ").title()
    for line in lines[:5]:
        if line.startswith("Name,") or ",Name," in line:
            continue
        parts = next(csv.reader([line]))
        if len(parts) >= 2 and parts[1].strip() and parts[0].strip() != "Date":
            # Letterboxd list CSVs put the real list title on row 2
            if len(parts) >= 3 and parts[1].strip():
                title = parts[1].strip()
                break
    idx = next((i for i, l in enumerate(lines) if l.startswith("Position,Name,Year")), -1)
    films = []
    if idx >= 0:
        for r in csv.DictReader(io.StringIO("\n".join(lines[idx:]))):
            name = (r.get("Name") or "").strip()
            if not name:
                continue
            y_txt = (r.get("Year") or "").strip()
            films.append({
                "name": name,
                "year": int(y_txt) if y_txt.isdigit() else None,
                "uri": (r.get("URL") or "").strip(),
            })
    return {"name": title, "films": films}


def main():
    if len(sys.argv) < 2:
        print("Usage: python build_data.py <letterboxd-export.zip>")
        sys.exit(1)

    zip_path = Path(sys.argv[1])
    with zipfile.ZipFile(zip_path) as zf:
        profile_rows = read_csv_from_zip(zf, "profile.csv")
        profile_name = "Buğra"
        username = "Bugthe"
        if profile_rows:
            username = (profile_rows[0].get("Username") or username).strip()
            profile_name = (profile_rows[0].get("Given Name") or username).strip()

        ratings_map = {}
        for r in read_csv_from_zip(zf, "ratings.csv"):
            k = film_key(r.get("Name"), r.get("Year"))
            try:
                ratings_map[k] = float(r["Rating"])
            except Exception:
                pass

        likes_set = {
            film_key(r.get("Name"), r.get("Year"))
            for r in read_csv_from_zip(zf, "likes/films.csv")
        }

        reviews_set = {
            film_key(r.get("Name"), r.get("Year"))
            for r in read_csv_from_zip(zf, "reviews.csv")
            if (r.get("Review") or "").strip()
        }

        diary = []
        for r in read_csv_from_zip(zf, "diary.csv"):
            name = (r.get("Name") or "").strip()
            if not name:
                continue
            y_txt = (r.get("Year") or "").strip()
            year = int(y_txt) if y_txt.isdigit() else None
            k = film_key(name, year)
            r_txt = (r.get("Rating") or "").strip()
            try:
                rating = float(r_txt) if r_txt else ratings_map.get(k)
            except Exception:
                rating = ratings_map.get(k)
            watched_date = (r.get("Watched Date") or r.get("Date") or "").strip()
            if not watched_date:
                continue
            tags = [t.strip() for t in (r.get("Tags") or "").split(",") if t.strip()]
            diary.append({
                "name": name,
                "year": year,
                "uri": (r.get("Letterboxd URI") or "").strip(),
                "date": watched_date,
                "loggedDate": (r.get("Date") or watched_date).strip(),
                "rating": rating,
                "rewatch": (r.get("Rewatch") or "").strip().lower() == "yes",
                "tags": tags,
                "liked": k in likes_set,
                "reviewed": k in reviews_set,
            })
        diary.sort(key=lambda d: d["date"])

        watched = []
        for r in read_csv_from_zip(zf, "watched.csv"):
            name = (r.get("Name") or "").strip()
            if not name:
                continue
            y_txt = (r.get("Year") or "").strip()
            year = int(y_txt) if y_txt.isdigit() else None
            k = film_key(name, year)
            watched.append({
                "name": name,
                "year": year,
                "uri": (r.get("Letterboxd URI") or "").strip(),
                "date": (r.get("Date") or "").strip(),
                "rating": ratings_map.get(k),
            })

        watchlist = []
        for r in read_csv_from_zip(zf, "watchlist.csv"):
            name = (r.get("Name") or "").strip()
            if not name:
                continue
            y_txt = (r.get("Year") or "").strip()
            watchlist.append({
                "name": name,
                "year": int(y_txt) if y_txt.isdigit() else None,
                "uri": (r.get("Letterboxd URI") or "").strip(),
                "date": (r.get("Date") or "").strip(),
            })

        lists = []
        for member in sorted(zf.namelist()):
            if member.startswith("lists/") and member.endswith(".csv"):
                lst = parse_list_csv(zf, member)
                if lst["films"]:
                    lists.append(lst)

    dataset = {
        "isDemo": False,
        "zipImported": True,
        "importedAt": "2026-12-19T11:28:00Z",
        "profileName": profile_name,
        "username": username,
        "diary": diary,
        "watched": watched,
        "watchlist": watchlist,
        "lists": lists,
    }
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(dataset, ensure_ascii=False), encoding="utf-8")
    print(f"Wrote {OUT_PATH}")
    print(f"  profile: {profile_name} (@{username})")
    print(f"  watched: {len(watched)}, diary: {len(diary)}, watchlist: {len(watchlist)}, lists: {len(lists)}")


if __name__ == "__main__":
    main()
