# Autonomy setup — the steps only David can do

Slice 1 of `docs/superpowers/specs/2026-12-05-autonomy-loop-design.md`. Each
step needs your own GitHub login. About ten minutes in total.

## 1. Log the GitHub CLI in (2 min)

In any terminal:

```
gh auth login
```

Choose **GitHub.com → HTTPS → Login with a web browser**. This login is yours
alone; agents never use it (they get the app's token instead, step 2).

## 2. Create the Robotech Runner app (5 min)

Open <https://github.com/settings/apps/new> and set:

| Field | Value |
|---|---|
| GitHub App name | `Robotech Runner` (add a suffix if taken) |
| Homepage URL | `https://github.com/baldie/Robotech` |
| Webhook → Active | **unticked** |
| Repository permissions → Contents | Read and write |
| Repository permissions → Issues | Read and write |
| Repository permissions → Pull requests | Read and write |
| Repository permissions → Commit statuses | Read and write |
| Repository permissions → Metadata | Read-only (forced) |
| Repository permissions → **Workflows** | **No access** — this is what stops agents editing Actions |
| Where can this app be installed? | Only on this account |

Then:

1. **Create GitHub App.** Note the **App ID** at the top of the page.
2. **Generate a private key.** A `.pem` file downloads. Move it to
   `C:\Users\David\.robotech-runner\app.pem` — outside both repos. Never commit
   it (`.gitignore` already blocks `*.pem`).
3. **Install App** (left sidebar) → your account → **Only select repositories**
   → `baldie/Robotech`.

Tell the agent the App ID. Nothing else.

## 3. Agent finishes the rest

Once step 1 is done, with your go-ahead given in the approved spec:

- the label set and the migration of every board card to issues;
- the `main` ruleset (pull request required, no force push, no deletion; you on
  the bypass list);
- the "Robotech" project board with auto-add.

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
