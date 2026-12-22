# Autonomy Slice 3: Release Gate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A build reaches robotech.baldie.ai only after a headless browser has seen it boot, render and fly.

**Architecture:** The game sets `window.__robotechReady` and counts frames. A Playwright boot check (`tools/release/boot-check.ts`) loads a URL with software WebGL and holds the controls for 30 seconds. A GitHub Action fires on Vercel's commit status. It resolves the deployment through Vercel's API, runs the boot check, promotes the build only while it is still `main`'s head, and keeps one `release-blocked` issue in step with the result. Promotion ships switched off (`PROMOTE = false`). It is switched on once David turns off auto-assign of the production domain.

**Tech Stack:** TypeScript, Playwright 1.65 (already a devDependency), Vercel REST API through `fetch`, `gh` and GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-05-autonomy-loop-design.md` §4, with two corrections found while planning (see Global Constraints).

## Global Constraints

- Chromium launch args are exactly `--use-gl=angle --use-angle=swiftshader-webgl --enable-unsafe-swiftshader`.
- Promote only if the deployed commit is still `main`'s head, checked again after the boot check.
- On failure, production stays on the last good build, and there is **one** open `release-blocked` issue, updated in place.
- Concurrency group `release`, with newer runs cancelling older ones.
- The Vercel token lives only in GitHub secrets: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`. It is never printed and never put in an error message.
- **Correction 1 (verified 2026-12-05):** Vercel posts a commit **status** with context `Vercel`, not GitHub deployments. The repo has 0 deployments. The trigger is `on: status`. The status `target_url` is the inspector URL `https://vercel.com/<scope>/<project>/<id>`, and the deployment ID is `dpl_<id>`.
- **Correction 2 (verified 2026-12-05):** deployment URLs (`*.vercel.app` other than the production alias) answer `302` to `vercel.com/sso-api`. The boot check sends the secret `VERCEL_AUTOMATION_BYPASS_SECRET` as `x-vercel-protection-bypass`, with `x-vercel-set-bypass-cookie: true`. David creates it under Vercel → Project → Settings → Deployment Protection → Protection Bypass for Automation.
- Vercel endpoints: `GET https://api.vercel.com/v13/deployments/{id}?teamId=…` and `POST https://api.vercel.com/v10/projects/{projectId}/promote/{deploymentId}?teamId=…`.
- Keep playing cheap: nothing here may slow `npm run dev`, change what a player sees, or touch Vercel settings.

## Review Focus

1. A status for a preview (PR-branch) deployment, or a context other than `Vercel`, must neither run a production check nor cancel one already running. Pinned by the job `if:` and by `planRelease` returning `skip:not-production` (Task 3).
2. An older build whose check finishes after a newer commit lands is never promoted. Pinned by `afterCheck` returning `skip:superseded` (Task 3).
3. A missing or wrong bypass secret reports "behind Vercel Authentication", not a vague ready timeout. Pinned by `diagnoseUrl` (Task 2).
4. Vercel API failures, such as an expired token after a year, report the HTTP status and never the token. Pinned in `vercel.test.ts` (Task 3).
5. Repeated failures update one issue, and the next green run closes it with a comment. Pinned by `syncBlockedIssue` with a fake client (Task 4).

---

### Task 1: The ready signal

**Files:**
- Create: `src/ui/ready.ts`
- Test: `src/ui/ready.test.ts`
- Modify: `src/main.ts` (render loop), `src/main.test.ts`

**Interfaces:**
- Produces: `createReadySignal(target: ReadyTarget): () => void`, where `interface ReadyTarget { __robotechReady?: boolean; __robotechFrames?: number }`. The page exposes `window.__robotechReady === true` after the first rendered frame, and `window.__robotechFrames` counts rendered frames.

- [ ] **Step 1: Write the failing tests** in `src/ui/ready.test.ts`:
  - `sets ready on the first frame and counts frames`: target `{}`. Before any call, `__robotechReady` is undefined. After 3 calls, `{ __robotechReady: true, __robotechFrames: 3 }`.

  Add to `src/main.test.ts`, in the existing text-assertion style:
  - `marks a frame after rendering it`: the source contains `createReadySignal(window)`, and `frame();` appears after `game.render(` inside the `runRenderLoop` body.
- [ ] **Step 2: Run** `npx vitest run src/ui/ready.test.ts src/main.test.ts`. Expected: FAIL (module not found, missing text).
- [ ] **Step 3: Implement** `src/ui/ready.ts`. In `src/main.ts`, add `declare global { interface Window extends ReadyTarget {} }` in `ready.ts`, add `const frame = createReadySignal(window);` after `loading.remove();`, and add `frame();` straight after `game.render(pose, camera);`.
- [ ] **Step 4: Run** the same command, then `npm run check`. Expected: PASS, no type errors.
- [ ] **Step 5: Commit:** `feat(release): game signals ready and counts frames`.

### Task 2: The boot check

**Files:**
- Create: `tools/release/boot-check.ts` (library plus CLI), `tools/release/console.ts`
- Test: `tools/release/console.test.ts`
- Modify: `package.json` (script `"release:boot-check": "tsx tools/release/boot-check.ts"`), `CLAUDE.md` (mechanics table row)

**Interfaces:**
- Consumes: `window.__robotechReady` and `window.__robotechFrames` from Task 1.
- Produces:
  - `bootCheck(url: string, opts?: { bypass?: string; readyTimeoutMs?: number; flightMs?: number }): Promise<BootResult>`, where `type BootResult = { ok: true; frames: number } | { ok: false; reason: string; errors: string[] }`.
  - `ALLOWED_CONSOLE: RegExp[]` and `unexpectedErrors(messages: string[], allow?: RegExp[]): string[]`.
  - `diagnoseUrl(finalUrl: string): string | null`.

- [ ] **Step 1: Write the failing tests** in `tools/release/console.test.ts`:
  - `unexpectedErrors keeps messages no allowlist entry matches`: `unexpectedErrors(['boom', 'known noise'], [/known noise/])` → `['boom']`.
  - `diagnoseUrl names the Vercel login wall`: `diagnoseUrl('https://vercel.com/sso-api?url=x')` and `diagnoseUrl('https://vercel.com/login?next=x')` contain `behind Vercel Authentication` and `VERCEL_AUTOMATION_BYPASS_SECRET`. `diagnoseUrl('https://robotech.baldie.ai/')` → `null`.
- [ ] **Step 2: Run** `npx vitest run tools/release/console.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `console.ts`, then `boot-check.ts`. The check works through these stages in order:
  1. Launch with the Global Constraints args and a 1280×720 viewport. When `bypass` is given, set extra headers on the context.
  2. Collect `console` messages of type `error` and `pageerror` messages.
  3. `goto(url)`. If `diagnoseUrl(page.url())` returns a reason, fail with it.
  4. Wait for `__robotechReady` (default `readyTimeoutMs` 120 000), then for `__robotechFrames >= 30`.
  5. Focus `#scene`, hold `KeyW` and `ArrowLeft` for `flightMs` (default 30 000), and release them.
  6. Fail unless frames rose by at least 30 during the flight and `#throttle` text is no longer `50%`.
  7. Fail on any `unexpectedErrors`. Always close the browser.

  The CLI is `release:boot-check <url>` (bypass taken from env `VERCEL_AUTOMATION_BYPASS_SECRET`). It prints the result as one JSON line and exits 1 when `!ok`. `ALLOWED_CONSOLE` starts empty. Add an entry only for noise seen in Step 5, with a comment saying why each one is harmless.
- [ ] **Step 4: Run** `npx vitest run tools/release/console.test.ts`. Expected: PASS.
- [ ] **Step 5: Verify against real pages.** Run `npm run build && npm run preview` (port 4173; stop the server afterwards), then `npm run release:boot-check -- http://localhost:4173/`. Expected: `{"ok":true,…}` and exit code 0. Next run `npm run release:boot-check -- https://robotech-git-main-david-baldie-s-projects.vercel.app/`. Expected: `ok:false` with the Vercel Authentication reason, within a few seconds. Then run it against `https://example.com/` with `readyTimeoutMs` set by env `BOOT_READY_TIMEOUT_MS=5000`. Expected: `ok:false`, a ready-timeout reason, exit code 1.
- [ ] **Step 6: Commit:** `feat(release): headless boot check with software WebGL`.

### Task 3: Vercel client and the release decision

**Files:**
- Create: `tools/release/vercel.ts`, `tools/release/gate.ts`, `tools/release/config.ts`
- Test: `tools/release/vercel.test.ts`, `tools/release/gate.test.ts`

**Interfaces:**
- Produces:
  - `deploymentIdFromInspectorUrl(url: string): string | null`.
  - `interface Deployment { id: string; url: string; target: string | null; readyState: string; sha: string | null }`.
  - `vercelClient(opts: { token: string; teamId: string; fetch?: typeof fetch }) → { getDeployment(id: string): Promise<Deployment>; promote(projectId: string, deploymentId: string): Promise<void> }`.
  - `planRelease(i: { deployment: Deployment; statusSha: string; mainHead: string }): 'check' | 'skip:not-production' | 'skip:not-ready' | 'skip:sha-mismatch' | 'skip:not-main-head'`.
  - `afterCheck(i: { ok: boolean; sha: string; mainHeadNow: string; promoteEnabled: boolean }): 'promote' | 'check-only' | 'skip:superseded' | 'report'`.
  - `export const PROMOTE = false` in `config.ts`.

- [ ] **Step 1: Write the failing tests.**

  In `vercel.test.ts`:
  - `parses the inspector URL Vercel posts`: `'https://vercel.com/david-baldie-s-projects/robotech/4vrS612MyYgDbeHhGod8EmZ9X8HX'` → `'dpl_4vrS612MyYgDbeHhGod8EmZ9X8HX'`. `'https://evil.example/a/b/c'` and `'https://vercel.com/x'` → `null`.
  - `getDeployment calls v13 with the team and bearer token, and maps fields`: a fake fetch records the URL and headers and returns `{ id, url: 'robotech-abc.vercel.app', target: 'production', readyState: 'READY', meta: { githubCommitSha: 'abc' } }`. Assert the URL is `https://api.vercel.com/v13/deployments/dpl_1?teamId=team_1`, the header is `Authorization: Bearer tok`, and the result is `{ id, url: 'https://robotech-abc.vercel.app', target: 'production', readyState: 'READY', sha: 'abc' }`.
  - `promote POSTs to v10 promote`: the URL is `https://api.vercel.com/v10/projects/prj_1/promote/dpl_1?teamId=team_1` and the method is `POST`.
  - `errors carry the status, never the token`: the fake returns 403 with body `{"error":{"message":"Not authorized"}}`. The rejection message contains `403` and `Not authorized` and does not contain `tok`.

  In `gate.test.ts`:
  - `planRelease`: production, READY, SHA match, main head → `check`. `target: null` → `skip:not-production`. `readyState: 'ERROR'` → `skip:not-ready`. `deployment.sha !== statusSha` → `skip:sha-mismatch`. `mainHead` different → `skip:not-main-head`.
  - `afterCheck`: ok + head + enabled → `promote`. ok + head + disabled → `check-only`. ok + head moved → `skip:superseded`. Not ok + head → `report`. Not ok + head moved → `skip:superseded`, because a stale failure must not file an issue against a build that will never ship.
- [ ] **Step 2: Run** `npx vitest run tools/release/vercel.test.ts tools/release/gate.test.ts`. Expected: FAIL (modules not found).
- [ ] **Step 3: Implement.** In `vercel.ts`, accept only host `vercel.com` with exactly 3 path segments, where the last is `[A-Za-z0-9]+`. Read the error message from `error.message` in the JSON body, falling back to the status text.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit:** `feat(release): Vercel client and promotion rules`.

### Task 4: The release-blocked issue and the Action

**Files:**
- Create: `tools/release/blocked-issue.ts`, `tools/release/run.ts` (CLI orchestrator), `.github/workflows/release.yml`
- Test: `tools/release/blocked-issue.test.ts`
- Modify: `tools/autonomy/SETUP.md` (bypass secret step; later the auto-assign step), spec §4 (record both corrections)

**Interfaces:**
- Consumes: `bootCheck` (Task 2); `vercelClient`, `deploymentIdFromInspectorUrl`, `planRelease`, `afterCheck` and `PROMOTE` (Task 3).
- Produces:
  - `interface IssueClient { findOpen(label: string): Promise<{ number: number } | null>; create(title: string, body: string, labels: string[]): Promise<number>; editBody(n: number, body: string): Promise<void>; comment(n: number, body: string): Promise<void>; close(n: number): Promise<void> }`.
  - `syncBlockedIssue(gh: IssueClient, outcome: { ok: true; sha: string } | { ok: false; sha: string; url: string; reason: string; errors: string[]; runUrl: string }): Promise<'created' | 'updated' | 'closed' | 'none'>`.
  - `blockedBody(outcome): string`.

- [ ] **Step 1: Write the failing tests** in `blocked-issue.test.ts`, using an in-memory fake `IssueClient`:
  - `first failure creates one issue labelled release-blocked`: returns `created`, with labels `['release-blocked']`.
  - `second failure edits that issue's body instead of creating another`: returns `updated`; the fake holds 1 issue; its body contains the new SHA.
  - `success closes the open issue with a comment naming the good commit`: returns `closed`; the comment contains the SHA.
  - `success with nothing open does nothing`: returns `none`.
  - `body has the commit, URL, reason, run link, and errors in a fence, capped`: `blockedBody` with 2 000 errors of 100 chars is under 60 000 chars and contains a fenced block and the run URL.
- [ ] **Step 2: Run** `npx vitest run tools/release/blocked-issue.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `blocked-issue.ts` and `ghIssueClient()` (through `gh issue …`, using `GH_REPO`). Then write `run.ts`. It reads env `STATUS_SHA`, `STATUS_TARGET_URL`, `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `VERCEL_AUTOMATION_BYPASS_SECRET` and `RUN_URL`, and gets main's head with `gh api repos/{GH_REPO}/commits/main --jq .sha`. It then:
  1. Parses the deployment ID; an unparseable ID ends the run as a skip.
  2. Fetches the deployment and applies `planRelease`; a skip logs the reason and exits 0.
  3. Runs `bootCheck(deployment.url, { bypass })`.
  4. Re-reads main's head and applies `afterCheck`.
  5. On `promote`, calls `promote()`; on `report`, calls `syncBlockedIssue` with the failure; on `promote` or `check-only`, calls `syncBlockedIssue` with success.

  Any thrown error, such as a Vercel API error, becomes a `report` with that message, and the process exits 1.

  `release.yml`:
  - `on: status`; `permissions: contents: read, issues: write`.
  - Job `if: github.event.context == 'Vercel' && github.event.state == 'success' && contains(github.event.branches.*.name, 'main')`.
  - Job-level `concurrency: { group: release, cancel-in-progress: true }`, so statuses filtered out never cancel a check. `timeout-minutes: 15`.
  - Steps: checkout, setup-node 22 with npm cache, `npm ci`, `npx playwright install --with-deps chromium`, `npx tsx tools/release/run.ts`.
  - All event values go through `env:`, never `${{ }}` inside `run:`.
  - `RUN_URL` is `${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}`.
- [ ] **Step 4: Run** `npx vitest run tools/release` and then `npm run ci`. Expected: all pass.
- [ ] **Step 5: Commit:** `feat(release): gate Action, one release-blocked issue`.
- [ ] **Step 6: Live check after merge:** the merge commit's `Vercel` success status triggers `release.yml`. Expected: once David has added the bypass secret, the run logs `check-only` with `ok:true`. Without it, there is one `release-blocked` issue naming Vercel Authentication. No promotion happens either way while `PROMOTE = false`.

## Rollout (after the plan, outside its tasks)

1. David adds `VERCEL_AUTOMATION_BYPASS_SECRET`; one green `check-only` run follows.
2. David turns off auto-assign of the production domain in Vercel.
3. An agent sets `PROMOTE = true` in a PR. After its merge, the run promotes it, and the site shows that commit.
