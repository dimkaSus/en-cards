#!/usr/bin/env python3
"""Сборка data/words.json из CSV Octanove и файла переводов translations.tsv."""

import argparse
import csv
import json
import random
import re

CYRILLIC = re.compile(r"[А-Яа-яЁё]")
SOURCE = "Octanove Vocabulary Profile C1-C2 v1.0"
LICENSE = "CC BY-SA 4.0"


def load_csv(path):
    """Читает CSV (utf-8-sig) с колонками headword, pos, CEFR, notes.

    В источнике один и тот же (headword, pos) встречается несколько раз
    (разные значения слова или уровни). Карточка ключуется парой word|pos,
    поэтому дубли схлопываются: остаётся первая строка.
    """
    rows = []
    seen = set()
    with open(path, encoding="utf-8-sig", newline="") as f:
        for i, row in enumerate(csv.DictReader(f), start=2):
            headword = (row.get("headword") or "").strip()
            pos = (row.get("pos") or "").strip()
            level = (row.get("CEFR") or "").strip()
            if not headword:
                raise ValueError(f"пустой headword в строке {i} файла {path}")
            if (headword, pos) in seen:
                continue
            seen.add((headword, pos))
            rows.append({"headword": headword, "pos": pos, "level": level})
    return rows


def load_translations(path):
    """Читает TSV headword<TAB>pos<TAB>ru с поддержкой quoting."""
    result = {}
    with open(path, encoding="utf-8", newline="") as f:
        reader = csv.reader(f, delimiter="\t")
        header = next(reader, None)
        for i, row in enumerate(reader, start=2):
            if not row:
                continue
            if len(row) < 3:
                raise ValueError(f"строка {i} в {path}: ожидалось 3 поля, получено {len(row)}")
            word, pos, ru = row[0].strip(), row[1].strip(), row[2].strip()
            result[(word, pos)] = ru
    return result


def build_words(csv_path, tsv_path, out_path, seed=42, expected_count=2076):
    rows = load_csv(csv_path)
    translations = load_translations(tsv_path)

    if expected_count is not None and len(rows) != expected_count:
        raise ValueError(f"ожидалось {expected_count} слов в {csv_path}, получено {len(rows)}")

    words = []
    for r in rows:
        key = (r["headword"], r["pos"])
        if key not in translations:
            raise ValueError(f"нет перевода для {r['headword']} ({r['pos']})")
        ru = translations[key]
        if not ru:
            raise ValueError(f"пустой перевод для {r['headword']} ({r['pos']})")
        if not CYRILLIC.search(ru):
            raise ValueError(f"перевод без кириллицы для {r['headword']} ({r['pos']}): {ru!r}")
        words.append({"word": r["headword"], "pos": r["pos"], "level": r["level"], "ru": ru})

    rng = random.Random(seed)
    c1 = [w for w in words if w["level"] == "C1"]
    c2 = [w for w in words if w["level"] == "C2"]
    rng.shuffle(c1)
    rng.shuffle(c2)
    others = [w for w in words if w["level"] not in ("C1", "C2")]
    ordered = c1 + c2 + others

    data = {
        "meta": {"source": SOURCE, "license": LICENSE, "count": len(ordered)},
        "words": ordered,
    }
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    return data


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv_path")
    parser.add_argument("tsv_path")
    parser.add_argument("out_path")
    parser.add_argument("--expected-count", type=int, default=2076)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args(argv)
    try:
        data = build_words(
            args.csv_path, args.tsv_path, args.out_path,
            seed=args.seed, expected_count=args.expected_count,
        )
    except ValueError as e:
        raise SystemExit(f"ошибка сборки: {e}")
    print(f"собрано слов: {data['meta']['count']} → {args.out_path}")


if __name__ == "__main__":
    main()
