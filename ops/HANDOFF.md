# Handoff (local orchestrator, 2026-12-03, usage limit reached)

Lock released. Read ops/STATE.md, TASKS.md first.

## Done this session
- T-031 (Scryfall JSONL bulk) merged 1e5c64e; data-nightly green; `data` branch + site /data/ live (35,420 cards, 113,367 prints).
- T-013 (web data loader) merged e5a45a2.
- T-019 (design system) approved by reviewer (visual avg ~8.4, min 8); branch `t/T-019` f1ae8de; integrator agent was merging it - CHECK `git log origin/main` for "Merge T-019"; if absent, merge t/T-019 (no-ff), run checks, push.

## In flight (may have finished; check branches/worktrees under .claude/worktrees)
- T-033 builder (weekly Spellbook 429 backoff + cap, roles/overrides/rules real run, T-031 review nits): branch `t/T-033`, not yet reviewed.
- T-015 builder (collection store/import/backup): branch `t/T-015`, not yet reviewed.

## Next actions
1. Review (different agent) + integrate T-033, T-015. Then trigger `gh workflow run data-weekly`.
2. T-032 Lighthouse perf 87<90 (CI ok:false); scripts/ci/lighthouse.mjs also crashes on Windows (ERR_UNSUPPORTED_ESM_URL_SCHEME) - fix with pathToFileURL. Hero uses Scryfall named-card redirect images - likely LCP culprit.
3. T-016, T-018 (deps T-015/T-019/T-013), then T-021..T-030 follow-ups. Mapped: T-020 and T-026 done inside T-019; T-023 reversible_card: 92 default_cards printings dropped (no oracle_id); new layouts front_card/prepare/host seen.
Notes: local `pnpm check` is red from CRLF + Biome 2.6 vs 2.0 config drift (CI on Linux is the truth). Playwright webServer fails on Windows (BASE_PATH= env syntax): build with MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab and run vite preview on 4173.

## Update (later, same session)
- T-019 merged (aefd6a6). T-033 built (t/T-033 1500910: 429 backoff, MAX_COMBOS 10k, protects-creature tag, gzip cache self-heal). T-015 built (t/T-015 97e6d0d; no screenshots/axe yet; check it uses T-019 components).
- Reviewers were launched (T-033, T-015 incl. screenshots) and a T-032 builder (Lighthouse + Windows script fix, branch t/T-032). They may have finished or been cut off: check `git branch -a`, `.claude/worktrees/*`, and re-run reviews if no verdict is recorded. After T-033 merge: `gh workflow run data-weekly`.
- TASKS.md still shows T-019/T-015 as todo: update (T-019 done aefd6a6; T-015 review; T-033 review).

## Update 3
- data-weekly green (run 47175090611): `data` branch now has cards, prints, combos (10k, 2.07 MB), roles (14 tags incl. protects-creature), overrides, rules, metas. T-033 done bc67cd0.
- T-032 built (t/T-032 8874ebd, perf 89→99 locally via deferred Mana font); reviewer running. T-015 CHANGES sent to builder (UI rebuild with T-019 components, axe fix, replace confirm, screenshots).
