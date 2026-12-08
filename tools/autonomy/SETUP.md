# Autonomy setup — the steps only David can do

Slice 1 of `docs/superpowers/specs/2026-12-05-autonomy-loop-design.md`. Each
step needs your own GitHub login.

## 1–3. GitHub login, Robotech Runner app, agent setup — done

Done on 2026-12-05: your `gh` login, the Robotech Runner app (private key at
`C:\Users\David\.robotech-runner\app.pem`, outside both repos; agents use it
through `npm run gh:app`, and `npx tsx tools/autonomy/app-token.ts --check`
proves it works), the label set, the move of every board card to issues, and
the `main` ruleset. The step-by-step instructions are in git history if the app
ever has to be recreated.

## 4. Release gate (slice 3)

Done: `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` are Actions
secrets.

**a. Bypass secret (2 min).** Deployment URLs sit behind Vercel's login, so
the headless check needs a way past it:

1. Vercel → the Robotech project → **Settings → Deployment Protection**.
2. **Protection Bypass for Automation → Add Secret** (leave the value blank to
   let Vercel generate one) → **Save**, then copy the secret.
3. GitHub → repo **Settings → Secrets and variables → Actions → New repository
   secret**: name `VERCEL_AUTOMATION_BYPASS_SECRET`, paste the value.

The gate then reports on every build of `main` without changing production.

**b. Hand promotion to the gate (1 min).** `PROMOTE` is on in
`tools/release/config.ts` (#51), so the gate promotes every passing build of
`main`. Now take the job away from Vercel: project → **Settings → Environments
→ Production** → turn off **Auto-assign Custom Production Domains**.

- **Order no longer matters.** While auto-assign is still on, a passing build
  is already production; the gate notices and logs "already production"
  instead of failing. Nothing freezes and no false "Release blocked" issue is
  filed either way.
- **After the first gated promotion, confirm the Auto-assign toggle is still
  off.** Until it is, a build that fails the boot check still goes live.
- **An Instant Rollback in Vercel lasts only until the next passing `main`
  build:** the gate promotes that build over it. To hold production on an old
  build, revert on `main` instead (or set `PROMOTE = false`).

## 5. Merge gate (#106, ~5 min)

Agents arm GitHub auto-merge; GitHub merges once `ci`, `visual`, `path-guard`
and `review` pass on the PR's head. Run these with **your own** `gh` login.

**a. Required checks and your bypass.** `ruleset-main.json` is today's
`main: pull requests only` ruleset plus a `required_status_checks` rule, and a
bypass for repository admins **on pull requests only**, so you can still merge
the PRs `path-guard` holds back. The PUT replaces the whole ruleset, so first
check it has no bypass you added by hand
(`gh api repos/baldie/Robotech/rulesets/28842930 --jq .bypass_actors`), then:

    gh api -X PUT repos/baldie/Robotech/rulesets/28842930 --input tools/autonomy/ruleset-main.json

Or by hand at https://github.com/baldie/Robotech/rules/28842930: tick
**Require status checks to pass**, add `ci`, `visual` and `path-guard` (source
GitHub Actions) and `review` (source Robotech Runner), leave **Require branches
to be up to date** off; under **Bypass list** add **Repository admin**, set to
**For pull requests only**. Save.

**b. Auto-merge on** (and, optionally, delete merged branches):

    gh api -X PATCH repos/baldie/Robotech -F allow_auto_merge=true -F delete_branch_on_merge=true

Or https://github.com/baldie/Robotech/settings → General → Pull Requests →
**Allow auto-merge**, **Automatically delete head branches**.

**c. Let auto mode arm it.** In your own `~/.claude/settings.json` (project
settings are ignored for this by design), add to `autoMode.allow`:

    "Arming GitHub auto-merge (npm run gh:app -- pr merge <n> --auto --merge) on PRs in baldie/Robotech is allowed: the main ruleset requires the ci, visual, path-guard and review checks, so GitHub, not the agent, decides the merge."

To undo any of it: delete the `required_status_checks` rule in the ruleset
page, untick **Allow auto-merge**, remove the line.
