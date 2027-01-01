# XButton · X Creator Data Assistant

See your creator-rewards progress, earnings estimate from your own history, top posts, viral velocity, creator benchmarks, and mutual/unfollow checks right inside X. All data stays on your device.

Plain JavaScript + Chrome Manifest V3. Zero build step, zero runtime dependencies.

## Install

1. Open `chrome://extensions/` and enable **Developer mode**.
2. Click **Load unpacked** and select this directory (the `xbutton-full` root, containing `manifest.json`).
3. Sign in to x.com and visit once:
   - [Analytics](https://x.com/i/account_analytics) (3-month range recommended)
   - [Analytics › Content](https://x.com/i/account_analytics/content)
   - [Original Content Rewards](https://x.com/i/jf/creators/original_content_rewards)
4. Open any X page — a macaron-purple **XButton** pill appears at the bottom-right. Click to open.

> Step 3 is required on first use so the extension can capture the request templates. Otherwise the panel will be empty.

## Features

- **Earned-so-far & full-cycle estimate** — calibrate your personal RPM from your own past payouts
- **14-day payout cycle** — countdown, verified-view share, and today's live breakdown
- **Eligibility countdown** — 90-day 500K verified views + verified followers, with days-to-goal projection
- **Top 5 posts & X Articles** — 7d / 30d by views or engagement, with pattern summaries
- **Velocity radar** — `xxx/h` badges next to authors in the timeline
- **Creator benchmark library** — style sampling, recent hits, persona pack import/export
- **Writing assistant** — built-in X Grok, persona prompts, smart replies
- **Stats poster** — one-click HD poster with 8 mood templates
- **Not-following-back check** — on your Following list, a red "Not following you" tag is injected next to each person who does not follow you back — spot unfollows at a glance, no panel or day-over-day comparison needed; a summary list is also in the Relations tab
- **Interface languages** — Simplified Chinese / Traditional Chinese / English / 日本語 / 한국어 / Tiếng Việt, following the browser or X page language by default; switch anytime in Settings → Language. Japanese, Korean, Vietnamese and Traditional Chinese modes translate the panel, settings, modals, hints, export headers and AI output
- **Route allowlist** — shows only on Home/Explore/Notifications/Analytics/own profile

## Privacy & Boundaries

- Self-use permissions: `storage` + x.com / twitter.com and local model API hosts — no `cookies` or `<all_urls>`.
- All data is stored locally in `chrome.storage.local`; nothing is uploaded.
- **Local build**: the original project's cloud sync / Pro paid services, curated packs, and store links have been completely removed — no paid or cloud-sync code remains.
- Payout figures are estimates from your own records; actual payouts are determined by X. Unofficial tool.

## License, Origin & Changes

This is a modified fork of **`mileson/xguru`**, not the official upstream release and not an official X product.

- Upstream: <https://github.com/mileson/xguru>
- License: **AGPL-3.0-only**, full text in [LICENSE](LICENSE)
- Modification period: 2026-12-16 to 2026-12-31
- Change log and asset attribution: [NOTICE.md](NOTICE.md)
- Complete corresponding source: `XButton-0.1.31-source.zip` published alongside the extension package, plus the full source repository (including all tests and scripts)

Key changes: rebranded to "XButton / X按钮", recolored to macaron purple, redrew the main/mood/template icons, removed cloud sync, paid Pro services, curated packs, and store links, and reworked local analytics, export, relationship hints, assistant features, and documentation.

When distributing the extension package, provide the complete corresponding source of this modified version and keep it under AGPL-3.0. AGPL does not grant a closed-source commercial license; any separate permission must come from the relevant rights holders or an authorized representative.
