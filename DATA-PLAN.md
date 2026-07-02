# Data Plan

**Strategy**: client-only (no server).

**Rationale**: Macro logging is personal, offline-first, AuDHD daily-use tool. All state (targets, meals, foods, presets, weight entries) lives in localStorage. Food database is bundled client-side (~250 common foods + Rena/Chis staples like protein coffee), with optional OpenFoodFacts barcode lookup when online. No server sync needed, no cron, no external API dependency for core logging. Fully works on a plane / at SeaTac with bad wifi.

This web artifact has no server surface: no actions, no database, and no external data sources. State lives in the browser. If it later needs a server, update the plan via `web_artifact_submit_plan` with `data_strategy.kind = "internal_data"` or `"external_data"`.
