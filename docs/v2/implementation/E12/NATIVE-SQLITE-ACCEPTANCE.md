# Isolated SQLite comparison in the frozen E12 run

The existing 37 ordered commands and proof gates are unchanged. The ordinary
invocation still uses its existing transport. A separate --native-sqlite
switch opts the following named **synthetic** steps in, with a freshly created
private /tmp root. A caller cannot supply the root or configure application
environment variables. The runner rejects a missing/invalid connection
witness even when the original assertions and exit code indicate success.

| Existing step(s) | SQLite scope | Native proof (if opted in) |
|---|---|---|
| G0 | Current isolated migrations, bootstrap, SQLite readback and HTTP reads | Actual markers for current CLI, current production reading the development-push database without changing its bytes, and a separate current HTTP adapter open. The former development-push database itself is created with the legacy driver. |
| X1 claim and E02 | Current isolated application | The current adapter's fixed ready marker, emitted only after it opens and verifies its SQLite connection. |
| S1, T1 routes and sitemap | Default development schema-push comparisons | Existing development profile and original assertions, with no native transport claim. |
| X1 browser | Current isolated fixture, production-mode build and loopback pages | Fixed marker in the fixture/step output and a separate marker observed in the running loopback server's confined output. |
| E05 | Current isolated app and real route handlers on a fresh synthetic production-profile database | Fixed proof from actual CLI initialization and an actual in-process adapter open; the test still rejects inherited application settings before privately assembling its fixture. |
| R1 restore | Archived release makes and reads the old snapshots; current release migrates and opens the copies | Old create/read children are explicitly stripped of this opt-in. For the current release, actual restored application-read and actual fresh CLI-open markers are extracted from separate successful child receipts. The migration worker uses the same opt-in and current config; the marker is not an independent measurement of each internal migration connection. All old backup/hash/media/rollback and schema checks remain. |
| E01 | Default legacy driver and its current HTTP/SQL baseline | Remains a libsql control. T01-5 is **not** proof of a Node SQLite SQL budget or performance. |
| E12 numbered migration prefixes | Default legacy prefix comparison | Remains a legacy/SQLite file control. |
| Install, backup unit test, T1 originals, X1 materials and the remaining contract-only checks | Input preparation, files or non-application contract | No claim that the Node SQLite application transport was opened. |

The step totals do not mark the 60 approved acceptance cases, real-site
authorizations, real operations, human/browser device matrices or rollout
readiness as complete. Additional directory/page lifecycle contracts are
reported separately if present. This mode is not production enablement.

Manual A09 check (still pending): on an active single-language site with an ordinary page in the published menu, remove it only from the draft menu and save. Both the published menu and direct page must remain intact; an attempted withdrawal must return PUBLISH_BLOCKED without changing the published menu, direct URL, search result, sitemap or revision, and without a redirect or success receipt. Independent publication of active-site navigation remains outside this result.
