# Native SQLite transport prototype (isolated)

Requires the repository's locked Node 24.22.3, its existing TypeScript dev dependency and the standard R1 Python 3 tooling. Run from this branch with the locked dependencies available:

    node tests/builder/prototypes/node-sqlite/run.mjs

This is not a Payload adapter, route, or E12 runner. It accepts no arguments and opens only new synthetic files under a private temporary directory. Do not point it at an existing database. It leaves the synthetic snapshots and copies under the result's temporary evidence root. It runs in DELETE mode, checks the known SQLite source ID, and extracts only checked static up-migration SQL by AST. It intentionally doesn't claim to reproduce the Payload migration ledger or start the old application.

The selected business invariants are ported from E02's sequence, not the official E02 gate. The writer binds one scoped request to its own real connection across awaited work; all exposed reads and writes are bound, and statements don't escape. The runner explicitly calls the existing stopped-writes R1 backup and restore tool on cold synthetic copies and checks old-schema SQL projections, synthetic media hashes, and exact receipts after restore. It never starts the original libSQL application as a comparison. No claim of readiness for Payload, E04/E05, R1 official gates, or production is made.

The separate held-reader negative control intentionally forces a real COMMIT lock after the callback wrote a ready receipt. It requires rollback/no receipt; it is not evidence about the origin of the old E02 lock.
