#!/usr/bin/env python3
"""
Generate the complete character roster from AniPersonaCaps metadata.

The curated 102 in migrations/0002_seed.sql keep their locally downloaded art.
Every other unique (title, character) pair from metadata.jsonl is inserted with
traits derived from its wiki text and a direct Hugging Face image URL (CORS is
`*`), so all 50,653 characters are searchable without a 20 GB image download.

Usage:
  python3 scripts/build_full_roster.py --metadata /tmp/opencode/anipersona/metadata.jsonl

Output: full-seed/part-0001.sql … (2,000 rows per file) + manifest.json
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_characters import (  # noqa: E402
    TRAIT_WORDS,
    choose_archetype,
    clean_text,
    first_sentence,
    slugify,
    sql,
)

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "full-seed"
HF_BASE = "https://huggingface.co/datasets/mrzjy/AniPersonaCaps/resolve/main/"
CHUNK = 2000

# Very small genre map for the long tail; anything unmatched becomes "Anime".
GENRE_HINTS: list[tuple[tuple[str, ...], str]] = [
    (("jojo", "dragon ball", "one-punch", "attack on titan", "jujutsu", "demon slayer",
      "hunter x hunter", "hunter × hunter", "fullmetal", "bleach", "fairy tail",
      "black clover", "akame ga kill", "chainsaw", "my hero", "mob psycho",
      "phantom blood", "battle tendency", "steel ball", "stone ocean"), "Action"),
    (("re:zero", "konosuba", "overlord", "slime", "mushoku", "sword art", "isekai",
      "no game no life", "fate/", "tanaka", "kono suba", "that time i got"), "Isekai"),
    (("love", "romance", "kaguya", "horimiya", "toradora", "nisekoi", "oregairu",
      "my teen romantic", "daily lives of high school boys", "listen to my heart"), "Romance"),
    (("haikyuu", "blue lock", "yuri!!!", "kuroko", "prince of tennis", "hikaru no go",
      "initial d", "major", "diamond no ace", "free!"), "Sports"),
    (("steins;gate", "code geass", "psycho-pass", "ghost in the shell", "edge runners",
      "cyberpunk", "nier", "86", "violet evergarden", "planetes", "serial experiments"), "Sci-Fi"),
    (("death note", "tokyo ghoul", "monogatari", "danganronpa", "vinland saga",
      "berserk", "blade of the immortal", "japan sink", "elfen lied", "another"), "Seinen"),
    (("bocchi", "hololive", "idol", "yuru", "hark", "k-on", "aikatsu", "lovelive",
      "love live", "gakuen", "slice", "school", "daily life"), "Slice of Life"),
    (("conan", "detective", "cases", "mystery", "dangan", "touhou"), "Seinen"),
    (("fantasy", "magic", "dragon", "goblin", "elf", "dwarf", "magic knight"), "Fantasy"),
    (("comedy", "gag", "funny", "nichijou", "lucky star", "gintama"), "Comedy"),
]


def category_for(title: str) -> str:
    low = title.lower()
    for needles, category in GENRE_HINTS:
        if any(needle in low for needle in needles):
            return category
    return "Anime"


def image_url(file_name: str) -> str:
    return HF_BASE + urllib.parse.quote(str(file_name).lstrip("/"))


def normalize(text: str, limit: int) -> str:
    text = clean_text(text)
    text = text.replace("[[", "").replace("]]", "")
    text = re.sub(r"\([^)]{0,120}\)", " ", text)
    text = " ".join(text.split())
    if len(text) > limit:
        text = text[:limit].rsplit(" ", 1)[0].rstrip(",;:") + "…"
    return text


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--metadata", default="/tmp/opencode/anipersona/metadata.jsonl")
    parser.add_argument("--limit", type=int, default=0, help="Only process the first N records.")
    parser.add_argument("--chunk", type=int, default=CHUNK)
    args = parser.parse_args()

    metadata = Path(args.metadata)
    if not metadata.exists():
        sys.exit(f"metadata.jsonl not found at {metadata}")

    curated_ids: set[str] = set()
    curated = ROOT / "scripts" / ".cache" / "characters.json"
    if curated.exists():
        curated_ids = {entry["id"] for entry in json.loads(curated.read_text(encoding="utf-8"))}

    # Keep one record per (title, character) — the dataset has no duplicates today,
    # but this guards against future appended rows.
    rows: dict[tuple[str, str], dict] = {}
    with metadata.open("r", encoding="utf-8") as handle:
        for index, line in enumerate(handle):
            if args.limit and index >= args.limit:
                break
            try:
                record = json.loads(line)
            except json.JSONDecodeError:
                continue
            key = (record.get("title", ""), record.get("character", ""))
            if not key[1] or key in rows:
                continue
            rows[key] = record

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for old in OUT_DIR.glob("part-*.sql"):
        old.unlink()

    used_slugs: set[str] = set(curated_ids)
    generated: list[dict] = []
    for (title, character), record in rows.items():
        name = normalize(character, 80) or "Unknown"
        slug_base = slugify(name) or "character"
        slug = slug_base
        if slug in used_slugs:
            suffix = hashlib.sha1(f"{title}|{character}".encode("utf-8")).hexdigest()[:8]
            slug = f"{slug_base}-{suffix}"
            counter = 2
            while slug in used_slugs:
                slug = f"{slug_base}-{suffix}-{counter}"
                counter += 1
        used_slugs.add(slug)

        personality = normalize(record.get("personality") or "", 1600)
        appearance = normalize(record.get("appearance") or "", 900)
        traits = []
        blob = (personality + " " + appearance).lower()
        for word in TRAIT_WORDS:
            if word in blob and word not in traits:
                traits.append(word)
            if len(traits) >= 6:
                break
        if not traits:
            traits = ["observant", "guarded", "curious"]

        archetype, greeting_template, style = choose_archetype(traits)
        description = normalize(personality or appearance, 380)
        tagline = first_sentence(description) or first_sentence(appearance) or f"{name} from {title}."
        category = category_for(title)
        generated.append({
            "id": f"char_{slug}",
            "slug": slug,
            "name": name,
            "universe": normalize(title, 120),
            "category": category,
            "avatar_url": image_url(record.get("file_name") or ""),
            "tagline": tagline,
            "description": description,
            "personality": json.dumps(traits),
            "appearance": appearance,
            "speaking_style": style,
            "greeting": greeting_template.replace("{name}", name),
            "tags": json.dumps([category, title] + traits[:3]),
            "popularity": 0,
            "source": record.get("url") or "",
            "archetype": archetype,
        })

    parts = 0
    for start in range(0, len(generated), args.chunk):
        batch = generated[start : start + args.chunk]
        lines = [
            "-- Generated by scripts/build_full_roster.py — do not edit by hand.",
            "-- All character art and biography text belongs to the original creators.",
            "PRAGMA foreign_keys = ON;",
            "",
        ]
        for entry in batch:
            lines.append(
                "INSERT OR IGNORE INTO characters (id, slug, name, universe, category, avatar_url, "
                "tagline, description, personality, appearance, speaking_style, greeting, tags, "
                "popularity, is_official, created_at)\n"
                f"VALUES ({sql(entry['id'])}, {sql(entry['slug'])}, {sql(entry['name'])}, "
                f"{sql(entry['universe'])}, {sql(entry['category'])}, {sql(entry['avatar_url'])}, "
                f"{sql(entry['tagline'])}, {sql(entry['description'])}, {sql(entry['personality'])}, "
                f"{sql(entry['appearance'])}, {sql(entry['speaking_style'])}, {sql(entry['greeting'])}, "
                f"{sql(entry['tags'])}, {entry['popularity']}, 0, '2026-01-01T00:00:00.000Z');"
            )
        parts += 1
        (OUT_DIR / f"part-{parts:04d}.sql").write_text("\n".join(lines) + "\n", encoding="utf-8")

    manifest = {
        "source": "mrzjy/AniPersonaCaps metadata.jsonl",
        "characters": len(generated),
        "parts": parts,
        "chunk": args.chunk,
        "curated_preserved": len(curated_ids),
        "note": "Curated characters keep local WebP art; the rest use direct HF image URLs.",
    }
    (OUT_DIR / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Wrote {len(generated)} characters across {parts} files → {OUT_DIR.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
