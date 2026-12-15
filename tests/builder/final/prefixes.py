"""E12 extension for X1 and newer registered boundaries, isolated and synthetic only."""
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import sys
import tempfile
from contextlib import closing

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "scripts/r1"))
from upgrade_offline import check, manifest_rows, ro, upgrade, worker


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def history(db):
    with ro(db) as con:
        check(con)
        return [name for name, _ in manifest_rows(con)]


def inventory(db):
    with ro(db) as con:
        check(con)
        return dict(con.execute("""
            SELECT id, json_array(receipt_no,site_id,status,claimed_by,claimed_by_name,claimed_at,selection)
            FROM inquiries
        """))


def exercise(work, prefix, head):
    source, upgraded = work / "source.sqlite", work / "upgraded.sqlite"
    source.touch(mode=0o600)
    worker(source, f"prefix:{prefix}")
    assert history(source) == head[:prefix]
    with closing(sqlite3.connect(source)) as con, con:
        con.execute("PRAGMA foreign_keys=ON")
        con.execute("INSERT INTO sites(id,slug,domain) VALUES(1,'test-only','test-only.invalid')")
        con.execute("INSERT INTO users(id,display_name,role,email) VALUES(1,'Test','business','test@example.invalid')")
        con.execute("""INSERT INTO inquiries
            (id,receipt_no,site_id,contact_name,phone,message,status,claimed_by,claimed_by_name,claimed_at,selection)
            VALUES (1,'SYNTHETIC-OLD',1,'Sample','000','Synthetic','processing',1,'Test',
                    '2026-01-01T00:00:00Z','{"gradeCodes":["A","B"]}')""")
    original, before = digest(source), inventory(source)
    assert len(before) == 1
    result = upgrade(source, upgraded)
    assert result["mode"] == ("already-current" if prefix == len(head) else "registered-intermediate")
    assert result["rows_checked"] >= 3 and history(upgraded) == head
    assert inventory(upgraded) == before

    # After an upgrade, replacing the new database with the old backup would lose
    # a new receipt. Detect and enumerate the pending reconciliation, never replay.
    with closing(sqlite3.connect(upgraded)) as con, con:
        con.execute("PRAGMA foreign_keys=ON")
        con.execute("""INSERT INTO inquiries(id,receipt_no,site_id,contact_name,phone,message)
                       VALUES(2,'SYNTHETIC-NEW',1,'Sample','000','Synthetic')""")
        try:
            con.execute("UPDATE inquiries SET claimed_by = 2 WHERE id = 1")
        except sqlite3.IntegrityError as err:
            assert "R1_IMMUTABLE_INQUIRY_CLAIM" in str(err)
        else:
            raise AssertionError("previous claim could be overwritten")
    after = inventory(upgraded)
    assert before.items() <= after.items() and after.keys() - before.keys() == {2}
    assert digest(source) == original and inventory(source) == before
    return dict(prefix=prefix, sourceDigest=original, protectedClaim=True,
                newReceiptsToReconcile=1, blindRollbackAllowed=False, **result)


if __name__ == "__main__":
    if (not __debug__ or len(sys.argv) != 1 or Path.cwd().resolve() != ROOT or
            any(p.name != ".env.example" for p in ROOT.glob(".env*")) or
            any(k.startswith(("PORTAL_", "PAYLOAD_", "NEXT_PUBLIC_")) or
                k in ("DATABASE_URI", "NODE_OPTIONS", "NODE_ENV") for k in os.environ)):
        raise RuntimeError("fresh E12 process required")
    os.umask(0o077)
    with tempfile.TemporaryDirectory(prefix="hy-e12-prefix-") as tmp:
        base = Path(tmp).resolve()
        assert not base.is_relative_to(ROOT)
        current = base / "current.sqlite"
        current.touch(mode=0o600)
        worker(current, "target")
        head = history(current)
        assert head[:3] == ["20261209_101516_g0_initial", "20261209_103110_s1_t1_isolation_and_provenance",
                            "20261209_104812_x1_claim_and_selection"]
        checked = []
        for prefix in range(3, len(head) + 1):
            work = base / str(prefix)
            work.mkdir(mode=0o700)
            checked.append(exercise(work, prefix, head))
        print(json.dumps(dict(migrations=head, checked=checked)))
