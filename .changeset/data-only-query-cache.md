---
"@solidjs/start": patch
---

Fix data-only SPA hydration so streamed query data is consumed once: queries that resolve to `undefined` now keep their key in `_$HY.r` instead of being dropped (the client treats key presence as "has data", so a dropped key refetched on the first frame), and `seedInitialData` deletes each key when read and clears every unread key after the first render, so back/forward and bfcache restores no longer reuse the previous page's streamed records.
