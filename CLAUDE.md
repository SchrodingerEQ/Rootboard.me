# CLAUDE.md — Agent guide for Rootboard.me

Guidance for any AI agent (Claude Code, etc.) working in this repository.

> **Full current spec:** read `docs/SPEC.md` — it documents the as-built
> behavior (views, data invariants, OSK/kiosk quirks, update system) in
> detail. Keep it updated when behavior changes.
>
> **Decision records:** `docs/decisions/` holds short "why X over Y" notes.
> When you make a non-obvious design choice (library, architecture,
> protocol, policy), add a note there. See `docs/README.md` for the format.
>
> ⚠️ `docs/` is **tracked and public** (it syncs the project across
> machines via the repo — see `docs/decisions/0001`). Everything written
> there falls under the security review below: no hostnames, IPs, real
> names, or other deployment specifics — use generic placeholders.
>
> ⚠️ **Business information never goes in this repo.** Monetization,
> pricing, margins, revenue strategy, legal/trademark plans, and
> sales/pilot logistics live in Crucible-HQ `departments/pm/rootboard/`
> (private repo — it syncs across machines too, so strategy material
> still travels with the project). This applies to tracked files,
> commit messages, and release notes alike. A decision record that turns
> on business strategy gets a numbering **stub** here pointing to
> "private planning records" (see `docs/decisions/0005`). Technical and
> community-facing direction stays public.

## Project at a glance

- A touchscreen **Google Calendar kiosk** ("Rootboard"), designed to run 24/7 on a Raspberry Pi in Firefox kiosk mode.
- Stack: Express + React/Vite (TypeScript), `better-sqlite3` for storage (native module — must be `npm install`ed on the target, never copied between architectures).
- Storage: SQLite (`calendar.db`) only. Google auth is a **sign-in on the kiosk** (OAuth with PKCE, decision 0017): each unit reads its sign-in client from `data/google-oauth-client.json`, which is never in the repo, and keeps its tokens in `data/google-oauth.json`. A **service-account JSON key** remains the advanced path for self-hosters. There is no `DATABASE_URL`/Postgres path (removed 2026-11-11, decision 0002); a leftover `DATABASE_URL` in `.env` is ignored with a startup log line.
- Ships an **auto-update** feature (`server/services/updateService.ts`) that downloads the latest GitHub **release source tarball**, applies it, runs `npm install && npm run build`, and restarts under a supervisor (`scripts/start.sh` / systemd). Two channels, `stable` and `beta` (decision 0022); every release follows `docs/RELEASING.md`.
- Has a **community widget system** (contract: `docs/plans/widget-system/CONTRACT.md`; sideloaded folders in `/widgets/`, gitignored + update-preserved). Three companion public repos live under the same GitHub account: `rootboard-widget-template` (starter + tutorial + contribution guide, MIT), `rootboard-widget-grocery-list` (reference widget, MIT), `awesome-rootboard` (community list, CC0). Changes to the contract or host must keep those repos' docs in sync.
- Has a **theme engine** (spec: `docs/plans/theme-system/THEME-ENGINE-SPEC.md`; decision 0009). One token layer: the shadcn tokens in `client/src/index.css` `:root` are `var(--rb-*)` aliases — never add a literal color there. Themes are bundled modules in `client/src/themes/` validated by `shared/theme-manifest.ts` (every colour token required); `default.ts` is the copyable authoring reference. Four built-ins: Default and Deep Space (colours only), Winter Holiday (#55) and Spooky (#70), the last two with the founder's full-screen background, screensaver and logo, shaped confetti, text backing and 0.8-alpha surfaces; `winter-holiday.ts` and `spooky.ts` are the copyable examples for a theme with images. Still open on the theme line: the authoring guide and community (folder-drop) install, brief `docs/briefs/2026-11-23-remote-work/WP-08-theme-authoring-guide-community-install.md`. Manifest v2 (engine version 2, decision 0026) adds optional `font`, `shape`, `images` (five separate slots: background, header, sidebar, screensaver, logo) and `confettiShapes`; an absent field takes Default's value (the backfill rule; for an image slot, no image over the flat colour). Manifest v3 (engine version 3, decision 0027): the `background` image paints the whole shell (one picture under the rail, header bars and views; view roots fill with `--rb-view-fill`), `header` and `sidebar` are overlays, and an optional `backing` block sets the text backing of the header bar, nav rail and Dinner vote strip (`none`, `solid`, two-stop `gradient`; the engine builds the CSS, applied as longhands by the `rb-backing-*` classes). Theme images live in `client/src/themes/<id>/<slot>.<ext>` within the budget in `docs/plans/theme-system/THEME-ASSETS.md` (a spec enforces names, types, size and stripped metadata); they render only as `<img src>` or CSS `url()` of a bundle path, never inline SVG. Component corner radii and card-shadow blur go through `client/src/lib/theme-shape.ts` (`themeRadius`, `themeShadow`) so they follow the theme; pills, circles, sizes and touch targets never do. Active theme id lives in `data/config/dashboard.json`; a localStorage cache plus an inline script in `client/index.html` prevent a light flash at boot.
- **Restart and Turn off** are in Settings → System → Power (decision 0030): `server/services/powerService.ts` asks the login manager and then `systemctl`, as the app's own user; `POST /api/system/power` is kiosk-only. The permission is in `scripts/polkit/50-rootboard-network.rules`, a system file an app update cannot replace, so a unit set up before v1.9.6 refuses until the install line in `INSTALLATION.md` step 11 is run again.
- The app's own logo (the Rootboard tree, since v1.9.5) is `client/src/assets/rootboard-logo.png`; a theme's `images.logo` replaces it. The master artwork is in private company records, not here.
- Four first-party widgets live in `client/src/widgets/` (calendar, chores, dinner, what-to-wear); What to Wear's brief and plan are under `docs/plans/what-to-wear-widget/`.

## ⚠️ MANDATORY: security review before every push/release

**This is a PUBLIC repository, and the auto-updater pulls the release tarball onto every kiosk. Anything committed is doubly exposed.** Before committing, pushing, or cutting a release, the agent MUST run the following review and explicitly report the result to the user. Do not push if any check fails.

### 1. No secrets or credentials in tracked files
These are gitignored — confirm none are staged or force-added:
- `service-account.json` (Google service-account **private key**)
- `google_credentials.json` (legacy OAuth creds)
- `.env`, `.env.*` (may hold credentials, e.g. a leftover `DATABASE_URL` with a password)
- Any hardcoded API key, token, password, or `BEGIN ... PRIVATE KEY` block in source.

### 2. No personal data / PII
- `calendar.db`, `*.db`, `*.db-wal`, `*.db-shm` — contain **real family calendar events** (titles, locations, descriptions).
- `attached_assets/*` (nothing in it is tracked since 2026-12-17) — this folder has historically held **personal screenshots, hostnames, and IPs**.
- `*.log` (e.g. `firefox-kiosk.log`) — can contain IPs/hostnames.
- `.local/`, `.agents/`, `.cache/`, `.upm/` — agent artifacts that may contain personal data.

### 3. No identifying info hardcoded in source, docs, comments, commit messages, or release notes
- Real email addresses (the service-account `client_email`, personal Gmail).
- Internal **IP addresses** (`192.168.x.x` / `10.x.x.x` etc.), the kiosk's **hostname**, the Linux **username** it runs under, and absolute home paths (`/home/<user>/...`). Use generic placeholders in docs, never the real deployment's values.
- Real names beyond the project's public branding.
- Remember: **commit messages and release notes are public too.**

### 4. No business/strategy information
- Monetization, pricing, margins, revenue strategy, trademark/legal
  plans, sales/pilot logistics — none of it in tracked files, commit
  messages, or release notes. It belongs in Crucible-HQ
  `departments/pm/rootboard/` (see the warning block at the top).
  Grep the staged diff for tells like dollar amounts, `pricing`,
  `margin`, `revenue`, `trademark`, `BOM`.

### How to actually run the check
1. `git status` — verify no untracked secret/data file is about to be added. **Avoid blind `git add -A`/`git add .`**; stage files deliberately.
2. `git diff --cached` — read the staged diff in full before committing.
3. Grep the staged diff for tell-tale patterns, e.g.:
   `private_key`, `BEGIN PRIVATE KEY`, `client_email`, `192.168.`, `10.0.`, `/home/`, `@gmail.com`, known hostnames/usernames.
4. Confirm `.gitignore` still covers every sensitive path above.
5. Treat "what ships" as **everything tracked by git** (that's what lands in the public release tarball).
6. A **gitleaks** pre-commit hook (config: `.gitleaks.toml`, hook: `.githooks/`) automates steps 1–2 against staged content and blocks the commit on a hit. It is a safety net, **not** a replacement for this review: it does not scan commit messages, release notes, or existing history, and it can be bypassed with `--no-verify`. New clones must enable it once with `git config core.hooksPath .githooks`. The backstop is the `gitleaks · secret scan` CI job (`.github/workflows/ci.yml`), which scans the full git history on every PR and is a required check on `main`.

### If a secret was ever committed
Git history retains it even after deletion, and this repo is public — so **treat any previously committed secret as compromised**: rotate it immediately (regenerate the Google service-account key, etc.) and consider rewriting history.

Known case: the legacy OAuth token file `google_credentials.json` was committed in 2025 (nine commits, removed in `127ab64`). The grant was revoked on 2026-10-14 and history was not rewritten; those commits are allowlisted in `.gitleaks.toml` by file path AND commit, so the full-history CI scan passes while any new commit of that file is still blocked.

## Broader security checks before a release

- **Dependencies:** run `npm audit`; review high/critical findings (especially anything reachable from the request path). Do **not** run `npm audit fix --force` blindly — it can introduce breaking changes.
- **Update supply chain:** the updater downloads and *executes* code (npm lifecycle scripts + a fresh build). Keep the GitHub account protected (2FA), only ship from a trusted machine, and ensure download URLs stay **HTTPS** (`server/services/updateService.ts`). A compromised release auto-deploys to every kiosk.
- **No secrets in client bundle:** the service account is server-side only. Never expose secrets to the Vite client (no `VITE_`-prefixed secrets; they get inlined into public JS).
- **Update/rollback endpoints are localhost-only** (`server/routes.ts`). If a reverse proxy is ever added, set Express `trust proxy` correctly and re-verify the guard can't be bypassed via `X-Forwarded-For`.

## Cross-platform / deployment notes

- **Shell scripts must be LF** (enforced by `.gitattributes`). CRLF breaks `start.sh` on the Pi and in the auto-update flow.
- `reusePort` is enabled on non-Windows only (`server/index.ts`) — it throws `ENOTSUP` on Windows.
- After changing `server/**`, rebuild (`npm run build`) — the server is bundled into `dist/index.js`.
- On the Pi the app runs as a systemd service → `scripts/start.sh` (health-check + auto-rollback supervisor). The install guide's unit is `rootboard.service`, shipped with the other kiosk start-up files in `scripts/kiosk/` (decision 0029); a kiosk set up before that may still run the older `touchscreen-scheduler` unit. Files preserved across updates are listed in `PRESERVE_PATHS` (`updateService.ts`) and the `start.sh` rollback case — keep those two in sync.
- **`package-lock.json` is written with npm 11.** npm 10 (bundled with Node 22) lays out a few nested packages differently (e.g. its own `esbuild` copy under `vitest`), so npm 10's strict `npm ci` rejects the lock ("Missing: esbuild@… from lock file") even though it is valid. Plain `npm install` works on either version — that's what the updater, rollback and `start.sh` use, so kiosks are unaffected. For a strict install on npm 10, run `npx npm@11 ci`. CI does the equivalent: it installs `npm@11.16.0` before `npm ci`. Don't regenerate/commit the lock with npm 10: the next npm 11 install flips it back (and it strips npm 11's `libc` fields).
- **Hooks need gitleaks 8.25+**: the hook calls `gitleaks git --staged` (8.19+), and `.gitleaks.toml` uses global `[[allowlists]]` tables (added in 8.25.0). CI pins 8.30.1. Ubuntu/Debian `apt` ships an older version; use a GitHub release binary or `go install github.com/zricethezav/gitleaks/v8@latest`.

<!-- Crucible Creations — company principles digest.
     Source of truth: SchrodingerEQ/Crucible-HQ/CLAUDE.md
     Maintained by agent-ops. Do not edit here; propose changes in HQ. -->

## Crucible Creations principles (digest)

This product is built by Crucible Creations. All work in this repo
follows these non-negotiable rules:

1. **Privacy**: Never add analytics, tracking, telemetry, or
   third-party data collection. No user accounts unless functionally
   required.
2. **Transparent pricing**: Any pricing/paywall surface must disclose
   exactly what's included. Never gate previously free functionality
   or a user's existing work/data behind a charge.
3. **Clear purpose**: UI copy and store text state plainly what the
   product does and doesn't do. No overpromising.
4. **Value only accrues**: Never remove or degrade shipped
   functionality. Feature removal requires founder ratification in HQ
   — flag it, don't do it.
5. **Low overhead**: Prefer client-side/serverless approaches; treat
   any new ongoing infrastructure cost as a decision to flag, not a
   default.
6. **No dark patterns**: No manipulative flows anywhere — cancellation,
   upsells, notifications, engagement mechanics. We compete against
   companies that do this.
7. **Escalate, don't decide**: Monetization, pricing, legal, and
   feature-removal questions are decided in Crucible-HQ, not in this
   repo.

<!-- end digest -->

## Task tracking
Open work for this project is tracked in TASKS.md at repo root.
Check it when asked what's next or what's outstanding; when you
complete work that matches an open item, propose checking it off
(confirm with me first). Add new discovered work there, not in
ad-hoc notes.

## Pull requests and merging

Code in this repo follows `CODING-STANDARDS.md`: the Crucible kernel, the
same in every repo, plus this project's additions. Read it before writing
code. `/crucible-code-standards-review` reviews every diff against it.

This repo follows the company PR policy (`Crucible-HQ/PR-POLICY.md`, loaded
via the HQ import). Before any branch goes to main: run `/crucible-code-standards-review`
against `main`, then `/pr`. Never open a PR with red checks. Never apply a
lower tier than `/crucible-code-standards-review` reported.

Every change must pass `npm run check` (TypeScript), `npm test` and
`npm run lint` (ESLint with the React hooks rules, decision 0024) — the
same three steps CI runs.

After cloning, run `git config core.hooksPath .githooks` once so the gitleaks
pre-commit secret scan runs (PR-POLICY gate 4); CI scans the full history as
the backstop.

**What "done" means for this product:** none yet — to be set with the
founder (TASKS.md).

**Project-specific hard stops** (in addition to the company list; may add,
never remove):
- none yet — to be set with the founder (TASKS.md).

**Project-specific mandatory verifications:**
- none yet — to be set with the founder (TASKS.md).

Record the reasoning for any entry above in `docs/decisions/`.
