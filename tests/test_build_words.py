import csv
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_words


def write_csv(dirpath, rows, name="words.csv"):
    """rows: list of (headword, pos, level). Writes BOM + CRLF CSV like the source."""
    path = os.path.join(dirpath, name)
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f, lineterminator="\r\n")
        w.writerow(["headword", "pos", "CEFR", "notes"])
        for headword, pos, level in rows:
            w.writerow([headword, pos, level, ""])
    return path


def write_tsv(dirpath, rows, name="translations.tsv"):
    """rows: list of (headword, pos, ru). Written with csv quoting (tabs/quotes escaped)."""
    path = os.path.join(dirpath, name)
    with open(path, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, delimiter="\t", lineterminator="\n")
        w.writerow(["headword", "pos", "ru"])
        for row in rows:
            w.writerow(list(row))
    return path


class BuildWordsTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.dir = self._tmp.name

    def tearDown(self):
        self._tmp.cleanup()

    def build(self, csv_rows, tsv_rows, seed=42):
        csv_path = write_csv(self.dir, csv_rows)
        tsv_path = write_tsv(self.dir, tsv_rows)
        out_path = os.path.join(self.dir, "words.json")
        build_words.build_words(csv_path, tsv_path, out_path, seed=seed, expected_count=None)
        with open(out_path, encoding="utf-8") as f:
            return json.load(f)

    def test_reads_bom_crlf_csv(self):
        data = self.build(
            [("abhor", "verb", "C1"), ("cloak", "noun", "C1")],
            [("abhor", "verb", "ненавидеть"), ("cloak", "noun", "плащ")],
        )
        self.assertEqual(len(data["words"]), 2)
        self.assertEqual({w["word"] for w in data["words"]}, {"abhor", "cloak"})

    def test_c1_before_c2(self):
        data = self.build(
            [("abhor", "verb", "C2"), ("cloak", "noun", "C1")],
            [("abhor", "verb", "ненавидеть"), ("cloak", "noun", "плащ")],
        )
        self.assertEqual([w["level"] for w in data["words"]], ["C1", "C2"])
        self.assertEqual(data["words"][0]["word"], "cloak")

    def test_shuffle_deterministic_by_seed(self):
        rows = [(f"word{i:02d}", "noun", "C1") for i in range(40)]
        tsv = [(w, pos, f"слово{i}") for i, (w, pos, _) in enumerate(rows)]
        order_42a = [w["word"] for w in self.build(rows, tsv, seed=42)["words"]]
        order_42b = [w["word"] for w in self.build(rows, tsv, seed=42)["words"]]
        order_43 = [w["word"] for w in self.build(rows, tsv, seed=43)["words"]]
        self.assertEqual(order_42a, order_42b)
        self.assertNotEqual(order_42a, order_43)
        self.assertNotEqual(order_42a, [r[0] for r in rows])

    def test_same_word_different_pos_kept(self):
        data = self.build(
            [("abstract", "noun", "C1"), ("abstract", "adjective", "C1")],
            [("abstract", "noun", "конспект"), ("abstract", "adjective", "отвлечённый")],
        )
        self.assertEqual(len(data["words"]), 2)
        self.assertEqual({(w["word"], w["pos"]) for w in data["words"]},
                         {("abstract", "noun"), ("abstract", "adjective")})

    def test_missing_translation_raises_with_word_name(self):
        with self.assertRaises(ValueError) as ctx:
            self.build([("abhor", "verb", "C1")], [])
        self.assertIn("abhor", str(ctx.exception))

    def test_empty_translation_raises(self):
        with self.assertRaises(ValueError):
            self.build([("abhor", "verb", "C1")], [("abhor", "verb", "")])

    def test_latin_only_translation_raises(self):
        with self.assertRaises(ValueError):
            self.build([("abhor", "verb", "C1")], [("abhor", "verb", "test")])

    def test_quoted_tsv_with_tab_and_quote(self):
        ru = 'жалкий, "ничтожный"\tда'
        data = self.build([("abject", "adjective", "C1")], [("abject", "adjective", ru)])
        self.assertEqual(data["words"][0]["ru"], ru)

    def test_duplicate_word_pos_in_csv_deduped_first_wins(self):
        # Источник (Octanove) содержит один и тот же (word, pos) для разных значений.
        # Ключ карточки — word|pos, поэтому дубль схлопывается: остаётся первая строка.
        data = self.build(
            [("abhor", "verb", "C1"), ("abhor", "verb", "C2"), ("cloak", "noun", "C1")],
            [("abhor", "verb", "ненавидеть"), ("cloak", "noun", "плащ")],
        )
        self.assertEqual(len(data["words"]), 2)
        abhor = [w for w in data["words"] if w["word"] == "abhor"][0]
        self.assertEqual(abhor["level"], "C1")

    def test_empty_headword_raises(self):
        with self.assertRaises(ValueError):
            build_words.load_csv(
                write_csv(self.dir, [("", "noun", "C1")])
            )

    def test_output_structure(self):
        data = self.build(
            [("abhor", "verb", "C1")], [("abhor", "verb", "ненавидеть")]
        )
        self.assertEqual(data["meta"]["count"], len(data["words"]))
        self.assertEqual(data["meta"]["license"], "CC BY-SA 4.0")
        self.assertIn("Octanove", data["meta"]["source"])
        self.assertEqual(set(data["words"][0].keys()), {"word", "pos", "level", "ru"})


if __name__ == "__main__":
    unittest.main()
