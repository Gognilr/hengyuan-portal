"""Negative controls for the final recorder. No child process is launched on import."""
from pathlib import Path
import tempfile
import unittest

from run import ledger, steps, valid_proof


class Recorder(unittest.TestCase):
    def test_acceptance_is_never_inferred_from_script_counts(self):
        book = ledger("a" * 40)
        self.assertEqual(len(book["cases"]), 60)
        self.assertEqual(len(book["routes"]), 59)
        self.assertTrue(all(row["status"] == "pending" for row in book["cases"] + book["routes"]))
        self.assertIsNone(book["additionalActualRoutes"])
        queue = list(steps())
        self.assertEqual(len(queue), len({s.name for s in queue}))
        self.assertEqual([s.name for s in queue if s.name.startswith("e")], [f"e{i:02}" for i in range(1, 13)])
        names = [s.name for s in queue]
        self.assertEqual(names.index("e01"), names.index("g0") + 1)
        self.assertGreater(names.index("x1"), names.index("e01"))
        self.assertEqual(list(steps(Path("/tmp/explicit-offline-cache")))[0].argv[-2:],
                         ("--store-dir", "/tmp/explicit-offline-cache"))

    def test_missing_duplicate_or_skipped_is_not_a_pass(self):
        tap = "# tests 1\n# pass 1\n# fail 0\n# skipped 0\n# todo 0\n# cancelled 0\n"
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            self.assertTrue(valid_proof("tap", tap, root))
            for invalid in ("", tap * 2, tap.replace("1", "0"), tap.replace("skipped 0", "skipped 1"),
                            tap.replace("todo 0", "todo 1"), tap.replace("# tests", "# invalid")):
                self.assertFalse(valid_proof("tap", invalid, root))
            self.assertFalse(valid_proof("e01", tap, root))
            self.assertFalse(valid_proof("restore", "{}", root))
            self.assertFalse(valid_proof("backup", "Ran 4 tests in 0.4s\n\nOK (skipped=1)", root))
            self.assertFalse(valid_proof("x1", "PASS first actual operator owns persisted claim", root))


if __name__ == "__main__":
    unittest.main()
