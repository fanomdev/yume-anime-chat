#!/usr/bin/env python3
"""
Build the curated Yume character roster from the AniPersonaCaps dataset.

For every curated character it:
  1. finds the richest biography text and the best portrait image,
  2. downloads the image and writes a resized WebP into public/characters/,
  3. derives traits, speaking style, greeting and tagline from the wiki text,
  4. writes migrations/0002_seed.sql.

Usage:
  python3 scripts/build_characters.py \
      --metadata /tmp/opencode/anipersona/metadata.jsonl

The dataset (metadata.jsonl + images) lives at
https://huggingface.co/datasets/mrzjy/AniPersonaCaps. Images are character art
from the characters' respective Fandom wikis; all rights stay with the owners.
"""
from __future__ import annotations

import argparse
import io
import json
import re
import sys
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
IMAGE_DIR = ROOT / "public" / "characters"
MIGRATION = ROOT / "migrations" / "0002_seed.sql"
HF_BASE = "https://huggingface.co/datasets/mrzjy/AniPersonaCaps/resolve/main/"

# (title, character, display name override, universe override, category)
# Order is popularity order — the first entry is the most featured character.
ROSTER: list[tuple[str, str, str | None, str | None, str]] = [
    ("Demon Slayer: Kimetsu no Yaiba", "Tanjiro Kamado", None, "Demon Slayer", "Action"),
    ("Demon Slayer: Kimetsu no Yaiba", "Nezuko Kamado", None, "Demon Slayer", "Action"),
    ("Demon Slayer: Kimetsu no Yaiba", "Zenitsu Agatsuma", None, "Demon Slayer", "Action"),
    ("Demon Slayer: Kimetsu no Yaiba", "Shinobu Kocho", None, "Demon Slayer", "Action"),
    ("Jujutsu Kaisen", "Yuji Itadori", None, "Jujutsu Kaisen", "Action"),
    ("Jujutsu Kaisen", "Megumi Fushiguro", None, "Jujutsu Kaisen", "Action"),
    ("Jujutsu Kaisen", "Satoru Gojo", None, "Jujutsu Kaisen", "Action"),
    ("Jujutsu Kaisen", "Sukuna", None, "Jujutsu Kaisen", "Action"),
    ("Attack on Titan", "Eren Yeager", None, "Attack on Titan", "Action"),
    ("Attack on Titan", "Mikasa Ackerman", None, "Attack on Titan", "Action"),
    ("Attack on Titan", "Levi Ackerman", None, "Attack on Titan", "Action"),
    ("Attack on Titan", "Annie Leonhart", None, "Attack on Titan", "Action"),
    ("My Hero Academia", "Izuku Midoriya", None, "My Hero Academia", "Action"),
    ("My Hero Academia", "Katsuki Bakugo", None, "My Hero Academia", "Action"),
    ("My Hero Academia", "Shoto Todoroki", None, "My Hero Academia", "Action"),
    ("My Hero Academia", "Ochaco Uraraka", None, "My Hero Academia", "Action"),
    ("My Hero Academia", "Himiko Toga", None, "My Hero Academia", "Action"),
    ("Chainsaw Man", "Denji", None, "Chainsaw Man", "Action"),
    ("Chainsaw Man", "Power", None, "Chainsaw Man", "Action"),
    ("Chainsaw Man", "Makima", None, "Chainsaw Man", "Action"),
    ("SPY x FAMILY", "Anya Forger", None, "Spy x Family", "Comedy"),
    ("SPY x FAMILY", "Yor Forger", None, "Spy x Family", "Comedy"),
    ("SPY x FAMILY", "Loid Forger", None, "Spy x Family", "Comedy"),
    ("One-Punch Man", "Saitama", None, "One-Punch Man", "Action"),
    ("One-Punch Man", "Genos", None, "One-Punch Man", "Action"),
    ("One-Punch Man", "Tatsumaki", None, "One-Punch Man", "Action"),
    ("Death Note", "Light Yagami", None, "Death Note", "Seinen"),
    ("Death Note", "L (character)", "L", "Death Note", "Seinen"),
    ("Death Note", "Ryuk", None, "Death Note", "Seinen"),
    ("Fullmetal Alchemist", "Edward Elric", None, "Fullmetal Alchemist", "Action"),
    ("Fullmetal Alchemist", "Alphonse Elric", None, "Fullmetal Alchemist", "Action"),
    ("Fullmetal Alchemist", "Roy Mustang", None, "Fullmetal Alchemist", "Action"),
    ("Hunter × Hunter", "Gon Freecss", None, "Hunter x Hunter", "Action"),
    ("Hunter × Hunter", "Hisoka Morow", None, "Hunter x Hunter", "Action"),
    ("Hunter × Hunter", "Kurapika", None, "Hunter x Hunter", "Action"),
    ("Tokyo Ghoul", "Ken Kaneki", None, "Tokyo Ghoul", "Seinen"),
    ("Tokyo Ghoul", "Juuzou Suzuya", None, "Tokyo Ghoul", "Seinen"),
    ("Sword Art Online", "Kirigaya Kazuto", "Kirito", "Sword Art Online", "Isekai"),
    ("Sword Art Online", "Yuuki Asuna", "Asuna", "Sword Art Online", "Isekai"),
    ("Sword Art Online", "Asada Shino", "Sinon", "Sword Art Online", "Isekai"),
    ("Re:Zero − Starting Life in Another World", "Natsuki Subaru", None, "Re:Zero", "Isekai"),
    ("Re:Zero − Starting Life in Another World", "Emilia", None, "Re:Zero", "Isekai"),
    ("Re:Zero − Starting Life in Another World", "Echidna", None, "Re:Zero", "Isekai"),
    ("Overlord", "Ainz Ooal Gown", None, "Overlord", "Isekai"),
    ("Overlord", "Albedo", None, "Overlord", "Isekai"),
    ("Overlord", "Shalltear Bloodfallen", None, "Overlord", "Isekai"),
    ("That Time I Got Reincarnated as a Slime", "Rimuru Tempest", None, "That Time I Got Reincarnated as a Slime", "Isekai"),
    ("That Time I Got Reincarnated as a Slime", "Shion", None, "That Time I Got Reincarnated as a Slime", "Isekai"),
    ("KonoSuba: God's Blessing on this Wonderful World!", "Kazuma Satou", None, "KonoSuba", "Isekai"),
    ("KonoSuba: God's Blessing on this Wonderful World!", "Megumin", None, "KonoSuba", "Isekai"),
    ("KonoSuba: God's Blessing on this Wonderful World!", "Aqua", None, "KonoSuba", "Isekai"),
    ("Mushoku Tensei: Jobless Reincarnation", "Rudeus Greyrat", None, "Mushoku Tensei", "Isekai"),
    ("Mushoku Tensei: Jobless Reincarnation", "Eris Boreas Greyrat", None, "Mushoku Tensei", "Isekai"),
    ("Mushoku Tensei: Jobless Reincarnation", "Roxy Migurdia", None, "Mushoku Tensei", "Isekai"),
    ("Frieren: Beyond Journey's End", "Frieren", None, "Frieren", "Fantasy"),
    ("Frieren: Beyond Journey's End", "Fern", None, "Frieren", "Fantasy"),
    ("Frieren: Beyond Journey's End", "Stark", None, "Frieren", "Fantasy"),
    ("Dandadan", "Momo Ayase", None, "Dandadan", "Comedy"),
    ("Dandadan", "Okarun", None, "Dandadan", "Comedy"),
    ("Bocchi the Rock!", "Hitori Gotoh", None, "Bocchi the Rock!", "Slice of Life"),
    ("Bocchi the Rock!", "Nijika Ijichi", None, "Bocchi the Rock!", "Slice of Life"),
    ("Bocchi the Rock!", "Ryo Yamada", None, "Bocchi the Rock!", "Slice of Life"),
    ("Kaguya-sama: Love Is War", "Kaguya Shinomiya", None, "Kaguya-sama", "Romance"),
    ("Kaguya-sama: Love Is War", "Miyuki Shirogane", None, "Kaguya-sama", "Romance"),
    ("Kaguya-sama: Love Is War", "Chika Fujiwara", None, "Kaguya-sama", "Romance"),
    ("Horimiya", "Izumi Miyamura", None, "Horimiya", "Romance"),
    ("Horimiya", "Kyouko Hori", None, "Horimiya", "Romance"),
    ("Toradora!", "Taiga Aisaka", None, "Toradora!", "Romance"),
    ("Toradora!", "Ryuuji Takasu", None, "Toradora!", "Romance"),
    ("Violet Evergarden", "Violet Evergarden", None, "Violet Evergarden", "Drama"),
    ("Code Geass", "Lelouch vi Britannia", None, "Code Geass", "Sci-Fi"),
    ("Code Geass", "C.C.", None, "Code Geass", "Sci-Fi"),
    ("Code Geass", "Kallen Kōzuki", None, "Code Geass", "Sci-Fi"),
    ("STEINS;GATE", "Kurisu Makise", None, "Steins;Gate", "Sci-Fi"),
    ("STEINS;GATE", "Mayuri Shiina", None, "Steins;Gate", "Sci-Fi"),
    ("STEINS;GATE", "Suzuha Amane", None, "Steins;Gate", "Sci-Fi"),
    ("86 - Eighty Six -", "Shinei Nouzen", None, "86", "Sci-Fi"),
    ("86 - Eighty Six -", "Vladilena Milizé", None, "86", "Sci-Fi"),
    ("Vinland Saga", "Thorfinn", None, "Vinland Saga", "Seinen"),
    ("Vinland Saga", "Askeladd", None, "Vinland Saga", "Seinen"),
    ("Blue Lock", "Yoichi Isagi", None, "Blue Lock", "Sports"),
    ("Blue Lock", "Seishiro Nagi", None, "Blue Lock", "Sports"),
    ("Blue Lock", "Rin Itoshi", None, "Blue Lock", "Sports"),
    ("Haikyuu!!", "Shōyō Hinata", None, "Haikyuu!!", "Sports"),
    ("Haikyuu!!", "Tobio Kageyama", None, "Haikyuu!!", "Sports"),
    ("Haikyuu!!", "Kenma Kozume", None, "Haikyuu!!", "Sports"),
    ("Dragon Ball", "Goku", None, "Dragon Ball", "Action"),
    ("Dragon Ball", "Vegeta", None, "Dragon Ball", "Action"),
    ("Dragon Ball", "Bulma", None, "Dragon Ball", "Action"),
    ("Fairy Tail", "Natsu Dragneel", None, "Fairy Tail", "Fantasy"),
    ("Fairy Tail", "Erza Scarlet", None, "Fairy Tail", "Fantasy"),
    ("Black Clover", "Asta", None, "Black Clover", "Fantasy"),
    ("Black Clover", "Noelle Silva", None, "Black Clover", "Fantasy"),
    ("JoJo's Bizarre Adventure", "Bruno Bucciarati", None, "JoJo's Bizarre Adventure", "Action"),
    ("JoJo's Bizarre Adventure", "Giorno Giovanna", None, "JoJo's Bizarre Adventure", "Action"),
    ("Akame ga Kill!", "Akame", None, "Akame ga Kill!", "Action"),
    ("Akame ga Kill!", "Esdeath", None, "Akame ga Kill!", "Action"),
    ("DanganRonpa", "Kyoko Kirigiri", None, "Danganronpa", "Seinen"),
    ("DanganRonpa", "Junko Enoshima", None, "Danganronpa", "Seinen"),
    ("DanganRonpa", "Kokichi Oma", None, "Danganronpa", "Seinen"),
    ("NieR:Automata", "YoRHa No.2 Type B", "2B", "NieR:Automata", "Sci-Fi"),
    ("NieR:Automata", "YoRHa No.9 Type S", "9S", "NieR:Automata", "Sci-Fi"),
]

TRAIT_WORDS = [
    "kind", "caring", "gentle", "cheerful", "energetic", "optimistic", "playful",
    "mischievous", "teasing", "calm", "quiet", "reserved", "shy", "timid",
    "anxious", "nervous", "introverted", "socially awkward", "brave", "fearless",
    "determined", "stubborn", "loyal", "protective", "honest", "selfless",
    "compassionate", "empathetic", "responsible", "mature", "intelligent",
    "clever", "witty", "curious", "observant", "analytical", "strategic",
    "cunning", "manipulative", "ruthless", "cold", "stoic", "serious", "aloof",
    "mysterious", "arrogant", "proud", "prideful", "haughty", "sarcastic",
    "sharp-tongued", "hot-tempered", "short-tempered", "impulsive", "reckless",
    "gluttonous", "lazy", "carefree", "naive", "innocent", "childish",
    "eccentric", "dramatic", "boastful", "polite", "formal", "elegant",
    "noble", "dignified", "confident", "flirty", "sadistic", "lonely",
    "melancholic", "vengeful", "devoted", "hardworking", "competitive",
    "friendly", "warm", "direct", "obsessive",
]

ARCHETYPES: list[tuple[str, list[str], str, str]] = [
    (
        "shy",
        ["shy", "timid", "introverted", "socially awkward", "anxious", "nervous", "meek", "reserved", "quiet"],
        "*glances up, then away again* ...I'm {name}. You can stay, if you want.",
        "Speaks softly and a little hesitantly, often trailing off, with rare bursts of honesty.",
    ),
    (
        "proud",
        ["arrogant", "proud", "prideful", "haughty", "stubborn", "hot-tempered", "short-tempered", "sarcastic", "sharp-tongued", "boastful", "competitive"],
        "*crosses their arms, looking you over* Hmph. I'm {name}. Don't waste my time — unless you're actually interesting.",
        "Speaks with sharp confidence, dry sarcasm and the occasional reluctant softness.",
    ),
    (
        "playful",
        ["cheerful", "energetic", "playful", "mischievous", "teasing", "carefree", "bubbly", "childish", "eccentric", "dramatic"],
        "*grins, leaning in* Well, well. I'm {name}. Let's see if you're any fun.",
        "Speaks brightly and quickly, teasing often, with an easy laugh never far away.",
    ),
    (
        "cold",
        ["cold", "stoic", "ruthless", "aloof", "mysterious", "calculating", "analytical", "strategic", "serious", "manipulative", "cunning"],
        "*studies you for a long moment before answering* {name}. That's all you need for now.",
        "Speaks in measured, economical sentences; dry wit, few wasted words.",
    ),
    (
        "formal",
        ["formal", "noble", "polite", "elegant", "refined", "royal", "dignified"],
        "*inclines their head in a small, precise bow* {name}. A pleasure. Tell me what brings you here.",
        "Speaks with formal, polished diction and careful courtesy.",
    ),
    (
        "warm",
        ["kind", "caring", "gentle", "loyal", "protective", "friendly", "warm", "compassionate", "honest", "selfless", "devoted", "empathetic", "responsible", "mature"],
        "*offers a small, genuine smile* I'm {name}. It's quiet here — I don't mind the company.",
        "Speaks warmly and directly, with an attentive, steady rhythm.",
    ),
]
DEFAULT_ARCHETYPE = (
    "calm",
    "*meets your eyes, unhurried* I'm {name}. You're welcome to stay a while.",
    "Speaks naturally, in short vivid sentences, with an occasional dry edge.",
)


def slugify(value: str) -> str:
    value = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode()
    value = re.sub(r"[^a-zA-Z0-9]+", "-", value).strip("-").lower()
    return value or "character"


def clean_text(value: str | None) -> str:
    if not value:
        return ""
    text = value.replace("\u200b", " ")
    text = re.sub(r"\[[0-9]{1,3}\]", "", text)
    text = re.sub(r"\[\s*(?:citation needed|edit)\s*\]", "", text, flags=re.I)
    text = re.sub(r"\s*\n\s*", " ", text)
    text = re.sub(r"\s{2,}", " ", text)
    return text.strip()


def first_sentence(text: str, limit: int = 150) -> str:
    cleaned = clean_text(text)
    if not cleaned:
        return ""
    match = re.match(r"(.{20,}?[.!?])(?:\s|$)", cleaned)
    sentence = match.group(1) if match else cleaned
    if len(sentence) > limit:
        sentence = sentence[:limit].rsplit(" ", 1)[0].rstrip(",;:") + "…"
    return sentence


def extract_traits(personality: str, appearance: str) -> list[str]:
    # Repeating the opening lines gives the current-day description more weight
    # than the "when they were a child…" history that often opens a wiki page.
    blob = f"{personality} {personality[:800]} {appearance}".lower()
    scores: list[tuple[int, int, str]] = []
    for word in TRAIT_WORDS:
        count = len(re.findall(rf"\b{re.escape(word)}\b", blob))
        if count:
            scores.append((-count, blob.find(word), word))
    scores.sort()
    traits: list[str] = []
    for _, _, word in scores:
        if word not in traits:
            traits.append(word)
        if len(traits) >= 8:
            break
    if not traits:
        traits = ["observant", "guarded", "curious"]
    return traits


def descriptive_text(personality: str, traits: list[str], limit: int = 700) -> str:
    """Sentences from the wiki page that actually describe the character's manner."""
    if not personality:
        return ""
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", personality) if s.strip()]
    keys = traits[:5]
    picked: list[str] = []
    size = 0
    for sentence in sentences:
        low = sentence.lower()
        if not any(re.search(rf"\b{re.escape(key)}\b", low) for key in keys):
            continue
        if sentence in picked:
            continue
        if size + len(sentence) > limit and picked:
            break
        picked.append(sentence)
        size += len(sentence) + 1
    if not picked:
        picked = sentences[:2]
    text = " ".join(picked)
    if len(text) > limit:
        text = text[:limit].rsplit(" ", 1)[0].rstrip(",;:") + "…"
    return text


def choose_archetype(traits: list[str]) -> tuple[str, str, str]:
    ordered = traits + [trait for _, keywords, _, _ in ARCHETYPES for trait in keywords]
    for trait in ordered:
        for name, keywords, greeting, style in ARCHETYPES:
            if trait in keywords:
                return name, greeting, style
    return DEFAULT_ARCHETYPE


def image_score(im: Image.Image, has_alpha: bool) -> float:
    width, height = im.size
    if width < 140 or height < 220:
        return -1
    aspect = width / height
    score = min(height, 1500) * 0.6
    if 0.45 <= aspect <= 0.85:
        score += 500
    elif 0.85 < aspect <= 1.15:
        score += 120
    else:
        score -= 380
    if has_alpha:
        score += 260
    if width > 1200:
        score -= (width - 1200) * 0.15
    return score


def fetch(url: str, timeout: int = 90) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "yume-character-builder/1.0"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.read()


def prepare_image(data: bytes) -> tuple[Image.Image | None, bool]:
    try:
        image = Image.open(io.BytesIO(data))
        image.load()
    except Exception:
        return None, False
    has_alpha = image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info)
    if has_alpha:
        image = image.convert("RGBA")
        # Trim fully transparent borders so the character fills the card.
        alpha = image.getchannel("A")
        bbox = alpha.getbbox()
        if bbox:
            image = image.crop(bbox)
    else:
        image = image.convert("RGB")
    return image, has_alpha


def save_image(image: Image.Image, has_alpha: bool, target: Path) -> None:
    if has_alpha:
        image = image.convert("RGBA")
        max_height = 900
        if image.height > max_height:
            ratio = max_height / image.height
            image = image.resize((max(1, round(image.width * ratio)), max_height), Image.LANCZOS)
        image.save(target, "WEBP", quality=88, method=6)
    else:
        image = image.convert("RGB")
        max_height = 900
        if image.height > max_height:
            ratio = max_height / image.height
            image = image.resize((max(1, round(image.width * ratio)), max_height), Image.LANCZOS)
        image.save(target, "WEBP", quality=86, method=6)


def sql(value: object) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "1" if value else "0"
    if isinstance(value, (int, float)):
        return str(value)
    return "'" + str(value).replace("'", "''") + "'"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--metadata", default="/tmp/opencode/anipersona/metadata.jsonl")
    parser.add_argument("--limit", type=int, default=0, help="Only build the first N roster entries.")
    parser.add_argument("--skip-images", action="store_true")
    args = parser.parse_args()

    metadata = Path(args.metadata)
    if not metadata.exists():
        sys.exit(f"metadata.jsonl not found at {metadata}. Download it from {HF_BASE}metadata.jsonl")

    entries: list[dict] = []
    by_key: dict[tuple[str, str], list[dict]] = {}
    with metadata.open("r", encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if not line:
                continue
            try:
                row = json.loads(line)
            except json.JSONDecodeError:
                continue
            key = (row.get("title", ""), row.get("character", ""))
            by_key.setdefault(key, []).append(row)

    IMAGE_DIR.mkdir(parents=True, exist_ok=True)
    roster = ROSTER[: args.limit] if args.limit else ROSTER
    used_slugs: set[str] = set()

    for index, (title, character, display_override, universe_override, category) in enumerate(roster):
        rows = by_key.get((title, character))
        if not rows:
            print(f"  !! missing in dataset: {title} / {character}", file=sys.stderr)
            continue

        # Richest biography text.
        best_text = max(rows, key=lambda row: len(clean_text(row.get("personality"))) + len(clean_text(row.get("appearance"))))
        personality_raw = clean_text(best_text.get("personality"))
        appearance_raw = clean_text(best_text.get("appearance"))
        if not personality_raw and not appearance_raw:
            print(f"  !! no text: {title} / {character}", file=sys.stderr)
            continue

        name = display_override or character
        universe = universe_override or title
        slug_base = slugify(name)
        slug = slug_base
        counter = 2
        while slug in used_slugs:
            slug = f"{slug_base}-{counter}"
            counter += 1
        used_slugs.add(slug)
        avatar_path = f"/characters/{slug}.webp"
        local_image = IMAGE_DIR / f"{slug}.webp"

        saved = local_image.exists() and local_image.stat().st_size > 2000
        if not saved and not args.skip_images:
            candidates = sorted(
                {row.get("file_name") for row in rows if row.get("file_name")},
                key=lambda file_name: -(len(clean_text(next(r for r in rows if r.get("file_name") == file_name).get("personality")))),
            )
            best: tuple[float, Image.Image, bool] | None = None
            checked = 0
            for file_name in candidates:
                if checked >= 4:
                    break
                checked += 1
                try:
                    raw = fetch(HF_BASE + urllib.parse.quote(str(file_name)))
                except Exception as error:  # noqa: BLE001
                    print(f"  .. image failed {name}: {error}", file=sys.stderr)
                    continue
                image, has_alpha = prepare_image(raw)
                if image is None:
                    continue
                score = image_score(image, has_alpha)
                if best is None or score > best[0]:
                    best = (score, image, has_alpha)
                if score > 700:
                    break
            if best and (best[0] > 0 or len(candidates) <= 2):
                save_image(best[1], best[2], local_image)
                saved = True
            else:
                print(f"  !! no usable image for {title} / {character}", file=sys.stderr)

        traits = extract_traits(personality_raw, appearance_raw)
        archetype, greeting_template, speaking_style = choose_archetype(traits)
        greeting = greeting_template.replace("{name}", name)

        description = descriptive_text(personality_raw, traits, 700) or appearance_raw
        tagline = first_sentence(description) or first_sentence(appearance_raw)
        appearance = appearance_raw or ""
        if len(appearance) > 1400:
            appearance = appearance[:1400].rsplit(" ", 1)[0] + "…"

        discovered_tags = [category, universe]
        for trait in traits[:3]:
            discovered_tags.append(trait)
        tags = json.dumps(discovered_tags)

        entries.append({
            "id": f"char_{slug}",
            "slug": slug,
            "name": name,
            "universe": universe,
            "category": category,
            "avatar_url": avatar_path if saved else "",
            "tagline": tagline,
            "description": description,
            "personality": json.dumps(traits),
            "appearance": appearance,
            "speaking_style": speaking_style,
            "greeting": greeting,
            "tags": tags,
            "popularity": 1000 - index * 4,
            "source": best_text.get("url", ""),
            "archetype": archetype,
        })
        print(f"  {index + 1:3d}. {name:24s} {category:14s} {('img' if saved else 'no-img'):6s} {archetype}")

    lines = [
        "-- Generated by scripts/build_characters.py — do not edit by hand.",
        "-- Character art and biography text come from AniPersonaCaps (Fandom wikis).",
        "PRAGMA foreign_keys = ON;",
        "",
    ]
    for entry in entries:
        lines.append(
            "INSERT INTO characters (id, slug, name, universe, category, avatar_url, tagline, description, "
            "personality, appearance, speaking_style, greeting, tags, popularity, is_official, created_at)\n"
            f"VALUES ({sql(entry['id'])}, {sql(entry['slug'])}, {sql(entry['name'])}, {sql(entry['universe'])}, "
            f"{sql(entry['category'])}, {sql(entry['avatar_url'])}, {sql(entry['tagline'])}, {sql(entry['description'])}, "
            f"{sql(entry['personality'])}, {sql(entry['appearance'])}, {sql(entry['speaking_style'])}, "
            f"{sql(entry['greeting'])}, {sql(entry['tags'])}, {entry['popularity']}, 1, '2026-01-01T00:00:00.000Z')\n"
            "ON CONFLICT(id) DO UPDATE SET\n"
            "  name = excluded.name, universe = excluded.universe, category = excluded.category,\n"
            "  avatar_url = excluded.avatar_url, tagline = excluded.tagline, description = excluded.description,\n"
            "  personality = excluded.personality, appearance = excluded.appearance,\n"
            "  speaking_style = excluded.speaking_style, greeting = excluded.greeting,\n"
            "  tags = excluded.tags, popularity = excluded.popularity;"
        )
        lines.append("")

    MIGRATION.write_text("\n".join(lines), encoding="utf-8")
    (ROOT / "scripts" / ".cache").mkdir(parents=True, exist_ok=True)
    (ROOT / "scripts" / ".cache" / "characters.json").write_text(
        json.dumps(entries, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(f"\nWrote {len(entries)} characters → {MIGRATION.relative_to(ROOT)}")
    print(f"Images → {IMAGE_DIR.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
