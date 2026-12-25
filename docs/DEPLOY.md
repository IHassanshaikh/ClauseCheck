# docs/DEPLOY.md

**Project:** ClauseCheck
**Status:** Draft v1.0
**Last updated:** December 25, 2026
**Related docs:** ARCHITECTURE.md (deployment), DATA_MODEL.md (backup), TEST_PLAN.md (deployment verification)

## 1. Target

One web service on Render or Railway, Node 20 LTS, with a persistent disk mounted at `/app/data`. The app serves the UI and API from one origin. There is no separate frontend host.

**Decision by December 26:** Pick Render or Railway based on current free-tier persistent disk availability. Both have worked in past testing, but plan limits change. Confirm the disk feature on the chosen platform's pricing page before creating the service.

## 2. Environment Variables

| Variable | Required | Example | Notes |
|---|---|---|---|
| `GEMINI_API_KEY` | Yes | `AIza...` | Secret. Set in the host dashboard only. |
| `GEMINI_MODEL` | No | `gemini-3.6-flash` | Default in code. Change here if the model changes. |
| `DATABASE_PATH` | Yes | `/app/data/clausecheck.db` | Must be on the persistent disk |
| `MODEL_CACHE_DIR` | Yes | `/app/data/models` | Embedding model cache, survives redeploys |
| `MAX_UPLOAD_MB` | No | `10` | Upper limit is 10 |
| `REVIEW_CALL_DELAY_MS` | No | `4000` | Delay between Gemini calls |
| `LOG_LLM_PROMPTS` | No | `false` | Keep `false` on the deployed instance |
| `NODE_ENV` | Yes | `production` | Set by the platform or explicitly |
| `PORT` | Platform-set | | Read by `npm start` |

`.env.example` committed to the repository contains every variable above with an empty or example value. `.env` and `.env.local` are git-ignored.

## 3. Repository Preparation

Before the first deploy:

- [ ] `.gitignore` includes `.env`, `.env.local`, `data/`, `node_modules/`, `.next/`
- [ ] `package.json` engines field: `"node": ">=20"`
- [ ] `npm run build`, `npm run db:migrate`, and `npm run db:seed` all succeed locally from a clean clone
- [ ] `README.md` has setup steps and credits
- [ ] No API key in any committed file (run `git log -p | grep -i "AIza"` to check)
- [ ] `tests/eval/output/` contains the latest eval results

## 4. Build and Start Commands

| Setting | Value |
|---|---|
| Runtime | Node 20 |
| Build command | `npm ci && npm run build && npm run db:migrate && npm run db:seed` |
| Start command | `npm start` |
| Health check path | `/api/health` |

`npm run db:migrate` creates the database file, applies Drizzle migrations, and creates `vec_sections` after loading the sqlite-vec extension. Migrations are idempotent, so running them again on redeploy is safe.

`npm run db:seed` loads the rule sets. It is also run at startup, so a missing seed is recovered automatically.

**Build-time model download:** The embedding model is downloaded during the build step into `MODEL_CACHE_DIR` if the disk is mounted during builds. If it is not, the first server start downloads it, and the health check reports `embeddingModelLoaded: false` until the download finishes. Platforms that do not mount the disk during build use the start-time download. The first document upload waits for the model if needed.

## 5. Persistent Disk

| Setting | Value |
|---|---|
| Mount path | `/app/data` |
| Size | 1 GB is enough for the demo |
| Contents | `clausecheck.db`, `clausecheck.db-wal`, `clausecheck.db-shm`, `models/` |

Without this disk, every redeploy starts with an empty database. Confirm the disk before submission (TEST_PLAN 8).

## 6. Render Setup

1. Create a **New Web Service** from the GitHub repository. Branch: `main`.
2. Runtime: Node. Region: the one closest to most judges.
3. Build command and start command from Section 4.
4. Under **Disks**, add a disk named `clausecheck-data`, mount path `/app/data`, size 1 GB.
5. Under **Environment**, add the variables from Section 2. Mark `GEMINI_API_KEY` as secret.
6. Under **Health Check Path**, set `/api/health`.
7. Deploy. Watch the build log for the migration and seed messages.
8. Open the service URL and run the deployment verification (TEST_PLAN 8).

**Note:** Persistent disks on Render require a paid instance type on some plans. Check the current pricing before creating the service. If the free instance has no disk, use Railway (Section 7) or request the team's credit.

## 7. Railway Setup

1. Create a new project from the GitHub repository.
2. Add a **Volume** to the service, mount path `/app/data`.
3. Set build and start commands from Section 4 in the service settings.
4. Add environment variables from Section 2.
5. Under **Networking**, generate a public domain.
6. Set the health check path to `/api/health`.
7. Deploy and run the deployment verification.

## 8. Security Configuration

**Content Security Policy:** Set the following headers in `next.config.ts` for all pages:

```
default-src 'self';
script-src 'self' 'unsafe-inline';
style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
font-src 'self' https://fonts.gstatic.com;
img-src 'self' data:;
connect-src 'self';
frame-ancestors 'none';
```

`'unsafe-inline'` for scripts is needed by the Next.js runtime in this version. A nonce-based policy is future work.

**Other headers:** `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`.

**Secrets check:** The deployed page source and built JavaScript must not contain the Gemini key. The verification step in TEST_PLAN 8 searches the built client bundle for the key's first 8 characters.

**Outbound network:** The app needs HTTPS to `generativelanguage.googleapis.com` and to the model host for the first embedding model download (Hugging Face). Nothing else.

## 9. Pre-Submission Checklist

- [ ] Live URL opens in a private browser window with no login
- [ ] Upload, review, highlight, export all work on the live URL
- [ ] Redeploy keeps the database and a previously created review
- [ ] Health check returns `ok`
- [ ] Repository is public
- [ ] README renders on GitHub and includes architecture summary, setup steps, credits, limitations, and eval evidence
- [ ] Demo video is public or unlisted and between 2 and 4 minutes
- [ ] Devpost submission lists all team members
- [ ] All third-party libraries and the Gemini model are credited in the README

## 10. Rollback

- Keep the last working commit tagged (`v1.0-submission-candidate`).
- If a deploy breaks, redeploy the tagged commit from the platform dashboard.
- Never roll back the database. Schema changes are forward migrations (DATA_MODEL 6). If a migration is bad, restore the disk from the platform's snapshot if one exists, or re-upload the sample documents, which is quick because ingestion is short.

## 11. Known Operational Limits

- One instance only. SQLite with WAL supports a single writer.
- Free-tier Gemini quotas limit daily reviews. The app shows a clear message when the quota is reached.
- A cold start can take longer on free plans, and the first embedding model load adds time. Open the live URL a few minutes before judging starts.
- Free hosting plans may sleep idle services. Use a keep-warm check or open the URL before demos.

---

## Documentation Status

| Document | Status | Changes pending |
|---|---|---|
| PRD.md | Complete | None |
| ARCHITECTURE.md | Complete | Apply DATA_MODEL patch |
| DATA_MODEL.md | Complete | Apply `document_id` partition key patch |
| API.md | Complete | None |
| AGENTS.md | Complete | None |
| UI_SPEC.md | Complete | None |
| TEST_PLAN.md | Complete | None |
| DEPLOY.md | Complete | Confirm disk availability on chosen host |

**Before coding:** Confirm the Gemini model string and free-tier quotas in Google AI Studio, pick the host, and approve these documents. Then the Phase 1 scaffold can start on December 26.
