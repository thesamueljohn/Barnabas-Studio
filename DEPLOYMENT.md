# Deploying Barnabas Studio and Barnabas Publishing

Two separate apps:

| App | What it is | Where it lives |
| --- | --- | --- |
| **Barnabas Studio** | the design editor (this repo) | Vercel (or Netlify / Cloudflare) |
| **Barnabas Publishing** | the scheduler, a branded Postiz fork | Railway, or one VPS with Docker |

Studio sends finished designs to Publishing over its public API. Each can be deployed without the other; the Publishing Desk in Studio simply says "not set up" until it is connected.

Status: Studio's build and tests have been run. The Postiz fork and the Railway steps have **not** been built or run yet; the Railway part is the least certain, so check each step against Railway's current screens.

---

## 0. Make the secrets first

Generate random secrets (needs Node):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
Run it twice: one value for `JWT_SECRET` (Publishing), one you can use as a password. Choose your own team passcode (`PUBLISH_TEAM_PASSCODE`): a phrase the team can type.

---

## 1. Run Studio on your computer

```bash
pnpm install
pnpm dev            # http://localhost:3000
```
Needs Node 20+ and pnpm. Everything except Google Drive and the Publishing Desk works with no keys.

---

## 2. Get the Google key (for "Connect Google Drive")

One Google app for all users; users never type an ID.

1. Go to console.cloud.google.com → create a project (e.g. "Barnabas Studio").
2. **APIs & Services → Library** → enable **Google Drive API**.
3. **OAuth consent screen** → External → app name, support email. Add the scope `.../auth/drive.file` only.
4. **Publish the app** (move from "Testing" to "Production"). In Testing mode only 100 named users can sign in and sign-ins expire after 7 days.
5. **Credentials → Create credentials → OAuth client ID → Web application.**
   Authorized JavaScript origins: your Studio address (e.g. `https://studio.yourdomain.org`) **and** `http://localhost:3000`. No redirect URI is needed.
6. Copy the client ID (`...apps.googleusercontent.com`). It is public, not a secret.

Locally, put it in a `.env.local` file in the Studio folder:
```
NEXT_PUBLIC_GOOGLE_CLIENT_ID=123456-abc.apps.googleusercontent.com
```
You must be able to type your real address in step 5 first, so do this after you know Studio's final domain (Vercel gives you a `*.vercel.app` one immediately).

---

## 3. Deploy Studio on Vercel

1. Push this repo to GitHub (it already is in your account).
2. vercel.com → **Add New → Project** → import the repo. Framework: Next.js (detected). Build command `pnpm build`, install `pnpm install` (defaults are fine).
3. **Settings → Environment Variables** (add for Production):

| Name | Value | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | from step 2 | public; baked in at build |
| `POSTIZ_API_URL` | `https://<your-publishing-domain>/api/public/v1` | server-only; fill after section 4 |
| `POSTIZ_API_KEY` | from section 5 | server-only secret |
| `PUBLISH_TEAM_PASSCODE` | your passcode | server-only secret |
| `POSTIZ_REQUESTS_PER_HOUR` | optional, e.g. `600` | must match Publishing's `API_LIMIT` |

4. **Deploy.** Then redeploy whenever you change `NEXT_PUBLIC_` values (they are baked into the build).
5. Add your real Vercel address to the Google client's **Authorized JavaScript origins** (step 2.5), wait a few minutes, test **Settings → Storage → Connect Google Drive**.
6. Install it: open the https site in Chrome/Edge → Settings → Desktop app → Install.

Studio works without `POSTIZ_*` set; the Publishing Desk then shows a "not set up" notice.

---

## 4. Deploy Barnabas Publishing

Repo: `github.com/thesamueljohn/barnabas-postiz` (branch `main`).

Postiz is not one program. It needs: the app itself (frontend + backend + workers, behind nginx on port 5000), **PostgreSQL**, **Redis**, and **Temporal** (a job scheduler with its own Postgres and, in the stock setup, Elasticsearch). That is 5–6 services whichever host you pick.

### Option A (simplest, closest to what upstream tests): one small server with Docker
Any VPS with 4 GB RAM or more (Hetzner, DigitalOcean, etc.) and a domain pointing at it.
```bash
git clone https://github.com/thesamueljohn/barnabas-postiz.git
cd barnabas-postiz
# edit docker-compose.yaml (section 5), then:
docker compose -f docker-compose.yaml -f docker-compose.barnabas.yaml up -d --build
```
Put https in front (Caddy or nginx with Let's Encrypt, or Cloudflare) forwarding to port 4007. The first build takes a while and needs several GB of memory.

### Option B: Railway (what you asked for; more manual, not verified)
Railway does not run `docker-compose.yaml` directly; you create each service in one **project**:

1. railway.com → **New Project → Deploy from GitHub repo** → pick `barnabas-postiz`. This is the **app** service.
2. In the project add: **PostgreSQL** (database plugin) and **Redis** (database plugin).
3. Add Temporal's services (**New → Docker Image**):
   - A second **PostgreSQL** for Temporal (keep it separate from the app's).
   - `temporalio/auto-setup:1.28.1` with variables `DB=postgres12`, `DB_PORT`, `POSTGRES_USER`, `POSTGRES_PWD`, `POSTGRES_SEEDS` (the Temporal Postgres's private host), `TEMPORAL_NAMESPACE=default`, and the same `DYNAMIC_CONFIG_FILE_PATH`/Elasticsearch settings as the compose file. The compose file uses Elasticsearch (`elasticsearch:7.17.27`, needs about 1 GB RAM). Running Temporal on Postgres alone (`ENABLE_ES=false`) should also work and is cheaper, but I have not tested it.
4. **App service → Variables** (use Railway's `${{Service.VARIABLE}}` references so you don't copy passwords):
   - `RAILWAY_DOCKERFILE_PATH=Dockerfile.dev` (builds the fork from source)
   - `PORT=5000`
   - `DATABASE_URL` and `REDIS_URL` from the Postgres and Redis services
   - `TEMPORAL_ADDRESS=<temporal private host>:7233`
   - Everything in the table in section 5.
5. **App service → Settings → Networking → Generate Domain** (or add your own). Then set `MAIN_URL`, `FRONTEND_URL` to `https://<that domain>` and `NEXT_PUBLIC_BACKEND_URL` to the same plus `/api`. Redeploy.
6. Uploads: add a **Volume** to the app service mounted at `/uploads`, or use Cloudflare R2 (`STORAGE_PROVIDER=cloudflare` and the `CLOUDFLARE_*` variables) so images survive redeploys.
7. Check build memory: the build asks Node for 4 GB. If Railway's plan limits builds below that, the build fails; build on a bigger machine and push an image instead (Option A is easier).

Railway is usage-billed: expect 5–6 always-on services. Check their current pricing before committing.

---

## 5. Barnabas Publishing settings and where each key comes from

Set these on the app service (compose file or Railway variables):

| Variable | Value / where to get it |
| --- | --- |
| `MAIN_URL`, `FRONTEND_URL` | your public https address |
| `NEXT_PUBLIC_BACKEND_URL` | same address + `/api` |
| `BACKEND_INTERNAL_URL` | `http://localhost:3000` (as in the compose file) |
| `JWT_SECRET` | the random value from section 0 |
| `DATABASE_URL`, `REDIS_URL`, `TEMPORAL_ADDRESS` | from your Postgres, Redis and Temporal services |
| `IS_GENERAL` | `true` |
| `DISABLE_REGISTRATION` | `false` until you have created your first account, then `true` |
| `API_LIMIT` | requests per hour the public API allows (e.g. `600`); copy to Studio's `POSTIZ_REQUESTS_PER_HOUR` |
| `NEXT_PUBLIC_POLOTNO` | leave empty (hides Postiz's own editor) |
| `STORAGE_PROVIDER`, `UPLOAD_DIRECTORY` | `local` and `/uploads`, or Cloudflare R2 settings |

**Social network keys** (only for networks you use). Each network needs a developer app you create yourself; Postiz documents each one at docs.postiz.com (Providers section). The variables are in the compose file:

| Network | Variables | Created at |
| --- | --- | --- |
| Facebook and Instagram | `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` | developers.facebook.com (a Meta app; Instagram posting needs a Business/Creator account linked to a Page) |
| LinkedIn | `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` | linkedin.com/developers |
| X (Twitter) | `X_API_KEY`, `X_API_SECRET` | developer.x.com |
| Threads | `THREADS_APP_ID`, `THREADS_APP_SECRET` | the Meta developer portal |
| Others | see the compose file | each network's developer portal |

Each network asks for a redirect/callback address: use your Publishing address as Postiz's docs for that network say. Meta and some others need app review before the public can connect; connecting your own accounts as the app owner usually works first.

### The Postiz API key (the one Studio needs)
1. Open your Publishing address, **create the first account** (sign up).
2. Connect at least one channel (Launches → add channel).
3. **Settings → Public API** (name may vary) → copy the API key.
4. Put it in Studio as `POSTIZ_API_KEY` and set `POSTIZ_API_URL=https://<publishing-domain>/api/public/v1`. Redeploy Studio.

---

## 6. Order to do it in, and the first test

1. Studio on Vercel (section 3, without Postiz variables). Add the Google client ID, connect Drive, install the app.
2. Publishing (section 4), sign up, connect one test channel.
3. Copy the Postiz API key into Studio, redeploy.
4. In Studio: open a design → **Export → Send to Publishing Desk** → unlock with your passcode → save one **draft** to the test channel → confirm it appears in Postiz.
5. Only then connect real channels and schedule real posts.

## 7. Things to remember
- Secrets (`POSTIZ_API_KEY`, `PUBLISH_TEAM_PASSCODE`, `JWT_SECRET`, social secrets) live only in the hosts' environment settings. Never commit them.
- Hosting a modified Postiz means publishing its source (AGPL-3.0). The login page links to `github.com/thesamueljohn/barnabas-postiz`.
- Not tested live yet: real Google sign-in, a real Postiz install, real posting, the PWA install.
