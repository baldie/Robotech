# Pausing public distribution

How David pauses, and resumes, public access to the deployed game (#2161).
Owner-only: every step needs his Vercel or GitHub owner login. Nothing here is
done by an agent, nothing is deleted, and production keeps running behind the
block, so resuming is undoing the same switches.

This is a precautionary control, not a claim of rights clearance.

## Pause (about two minutes)

1. **Stop automatic redeploys.** On GitHub, Actions → **Deploy catch-up**
   (`deploy-catch-up.yml`, the only path from `main` to production since
   #1534) → **⋯ → Disable workflow**. Do the same for **Release**
   (`release.yml`), which promotes builds. Push deploys are already off
   (`git.deploymentEnabled` is `false` for every branch in `vercel.json`), so
   with these two disabled no merge, schedule or dispatch builds or promotes
   anything.
2. **Block the public.** In the Vercel dashboard, the project → **Firewall** →
   add a custom rule: *if Request Path starts with `/`, Deny*, and publish it.
   It answers every request (the page, the scripts and every file under
   `/assets/`, `/credits.txt`) with 403 on the production domain and on every
   `*.vercel.app` URL of the project, old deployments included. To keep a way
   in for himself, add a condition that excludes his own IP address.
   - If the plan's firewall does not offer the rule: **Settings → Deployment
     Protection → Vercel Authentication**, set to cover **All Deployments**
     (production too) if the plan allows it. Standard Protection alone covers
     previews and generated deployment URLs, not the production domain.
3. **Check it** from a private window on mobile data: the game's URL, an old
   `*.vercel.app` deployment URL from the project's Deployments list, and a
   direct file such as `/credits.txt` should all be refused.

`localhost` is untouched: `npm run dev`, `npm run preview` and `npm run latest`
build from the checkout and never go through Vercel.

## Resume

1. Vercel → Firewall → turn the deny rule off (or delete it), and publish. Or
   set Deployment Protection back as it was.
2. GitHub → Actions → re-enable **Deploy catch-up** and **Release**. The next
   push to `main`, or a manual run of Deploy catch-up, builds the current head.
3. Open the game's URL in a private window and check it loads and flies.

## If a rights holder objects

David receives the request and leads. Agents never reply to a rights holder.

1. David pauses the public game (steps above).
2. David tells the crew exactly which material is in dispute.
3. The crew replaces it with a safe alternative: an original or unrelated
   design, never another copy of the disputed one. It records the change in
   `CREDITS.md`: what was removed, what replaced it, its source and its
   license.
4. David responds to the rights holder.
5. David turns the game back on.

## What a pause does not cover

- **Git history.** The repository is public and keeps every past commit,
  including files removed since (Battle Stations, removed in #2161; Minmei's
  song, removed with it, is back in the game since #3472).
  A pause does not rewrite history or change the repository's visibility, by
  design.
- **Copies already downloaded.** Players' browser caches, forks and clones of
  the repository, and David's own local copies (`npm run latest`) stay where
  they are.
- **Screenshots on `decision-media`.** The shot and decision-card images on
  that branch stay reachable through GitHub.
- **The multiplayer relay** (Cloud Run, #1586) serves no game files; it only
  relays a room's messages, so it is not part of the pause.

## Not yet verified

The procedure above has not been tried on an isolated preview: agents do not
touch Vercel or GitHub settings. The first time David uses it, a check of a
preview deployment first (deny rule on, URL refused; rule off, URL loads)
confirms the plan offers the rule.
