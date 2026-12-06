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

Once step 1 is done the agent runs, under your login and with your go-ahead
already given in the approved spec:

- the label set and the migration of every board card to issues;
- the `main` ruleset (pull request required, no force push, no deletion; you on
  the bypass list);
- the "Robotech" project board with auto-add.
