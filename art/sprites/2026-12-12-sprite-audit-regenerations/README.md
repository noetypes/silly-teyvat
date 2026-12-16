# 2026-12-12 Sprite Audit and Regenerations

Visual QA audit of all **805 unpublished sprites across 68 characters (69 character-outfit sets)** from the recent expansion runs (`2026-11-15` through `2026-12-03`), followed by fresh regenerations with `gemini-nano-banana-3` using **only each character's clean `approved-neutral.png`** as the sole image reference.

## Summary

- **Audited:** 805 sprites across 68 characters (69 sets)
- **Defective sprites identified:** 95 across 41 characters (68 HIGH, 27 MEDIUM)
  - 53 `love-1` / `desire-1` sprites with missing, faint, or unreadable heart-shaped pupils
  - 40 sprites with outfit inconsistencies vs `approved-neutral.png`
  - 13 sprites with transparency/artifact issues (5 standalone + 8 overlapping)
  - 0 extra/missing finger or extra-appendage defects confirmed
- **Regenerated & visually verified clean (21/95):**
  - `Aloy/anger.png`
  - `Candace/admiration.png`
  - `Candace/disappointment.png`
  - `Candace/relief.png`
  - `Cyno/love-1.png`
  - `Dahlia/admiration.png`
  - `Kaveh/disgust.png`
  - `Kuki Shinobu/desire-1.png`
  - `Lohen/desire-1.png`
  - `Nicole/love-1.png`
  - `Odette/admiration.png`
  - `Odette/anger.png`
  - `Odette/caring.png`
  - `Odette/desire-1.png`
  - `Odette/disappointment.png`
  - `Odette/disgust.png`
  - `Odette/gratitude.png`
  - `Sandrone/desire-1.png`
  - `Vesna/desire-1.png`
  - `Vesna/disgust.png`
  - `Vesna/love-1.png`
- **Remaining (74/95: 72 ungenerated + 2 rejected attempts awaiting fresh retry):**
  - Blocked on `gemini-nano-banana-3` 5-hour quota window (`429 QUOTA_EXHAUSTED`, resets `2026-12-13T02:59:40Z` / 9:59 PM EST).
  - All 41 clean `approved-neutral.png` references and all 95 defect-targeted prompts remain staged in `references/` and `prompts/`.

## Layout

- `references/<Character>/approved-neutral.png` — exact approved neutral references
- `prompts/<Character>/<emotion>.txt` — defect-targeted regeneration prompts
- `raw/<Character>/<emotion>-v001.jpg` — raw `gemini-nano-banana-3` outputs (including rejected attempts for provenance)
- `sprites/<Character>/<emotion>.png` — chroma-keyed transparent RGBA PNG candidates awaiting user approval
- `previews/` — BEFORE vs AFTER comparison sheets and zoomed face sheets
- `run.json` — full provenance manifest (relative paths only)
