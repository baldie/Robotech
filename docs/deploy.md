# Deploying

The game is served from **robocross.vercel.app**. The old address,
`robotech.baldie.ai`, still serves the same build, whose page goes straight to
the new address with the same path and query (`index.html`, `<script id="moved">`).
Keep the old domain on the project: without it, old links and the saves they
carry over stop working. See `Decisions/0003-hosting-and-domain.md` for why.

## One-time setup (David)

Vercel's Git integration needs to be connected once. After that every push to
`main` deploys itself and nobody has to run anything.

1. Go to <https://vercel.com/new> and import **`baldie/Robotech`**.
2. Vercel reads `vercel.json`, so the build settings should already be right.
   Confirm they read:
   - Framework preset: **Other** (not Vite — `vercel.json` sets this explicitly)
   - Build command: `npm run build`
   - Output directory: `dist`
   - Install command: `npm install`
   - Node version: **26.x**, the current LTS. `package.json` `engines` allows
     `22.x || 24.x || 26.x`, and Vercel builds on the newest major that range
     allows, so it uses 26 whatever the dashboard says. CI and the release gate
     run 26 too. `.npmrc` sets `engine-strict=true`, so any other major fails
     the install rather than producing something subtly different. 22 and 24
     stay allowed only so an older local Node still installs.
3. Deploy. The first build gives a `*.vercel.app` URL — check it renders a
   rotating block on a dark ground before going further.
4. Project → **Settings → Domains** → add `robocross.vercel.app`, which needs no
   DNS, and the old address, `robotech.baldie.ai`.
5. For the old address, Vercel shows one DNS record to create. At whoever hosts
   `baldie.ai`'s DNS, add it:
   - Type **CNAME**, name **robotech**, value **cname.vercel-dns.com**
   - (If Vercel asks for an A record instead, use the address it gives rather
     than this one — it changes.)
6. Wait for the domain to verify. HTTPS is issued automatically.

## After that

- Push to `main` deploys to production.
- Any other branch gets a preview URL, which is the cheap way to look at
  something before it is the thing friends see.
- Build logs and rollbacks live in the Vercel dashboard. David, a bad deploy is
  one click for you to revert there; agents fix forward instead (below).

**Agents fix forward.** When a release breaks the live game, the fix goes to
the front of the queue, ahead of every other bug, and through the normal
checks. Agents never roll back a deployment. David can, from the Vercel
dashboard.

## Checking it

The bar from `CONSTITUTION.md` §4 is a friend clicking a link on an unknown
device and playing within seconds. Test it the way they will: a phone, on
mobile data, cold cache. Not localhost.

## Pausing public access

To pause and resume public distribution (#2161), see
[`distribution-pause.md`](distribution-pause.md).
