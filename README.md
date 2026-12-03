# campusbites-app

CampusBites is a canteen pre-ordering web app: students browse the menu and order ahead, canteen staff manage the menu
and move orders through preparing, ready and collected. It is the showcase application for an Applied DevOps (GitOps)
project with Argo CD, Kubernetes, Terraform, Prometheus and Grafana.

```
backend/      Node.js + Express REST API, PostgreSQL, migrations, 39 tests
frontend/     React web app served by nginx, 10 tests
loadtest/     k6 load test (autoscaling demo)
scripts/      smoke-test.sh (end-to-end check of any environment), demo/ (blocked pull request demo)
.github/      CI pipeline, promotion to prod, load test
docs/         Architecture, workflow, demo guide, security, infrastructure, structure, troubleshooting
```

| Repository | Role |
|---|---|
| `campusbites-app` (this one) | Code, tests, images, CI |
| [`campusbites-config`](https://github.com/ShahHunain/campusbites-config) | What runs on the cluster: manifests, Argo CD applications, monitoring. Watched by Argo CD |
| [`campusbites-infra`](https://github.com/ShahHunain/campusbites-infra) | Terraform: the AWS server, or a free local kind cluster, with Argo CD bootstrapped |

Live (AWS, ap-southeast-2): dev http://dev.13.239.160.62.sslip.io, prod http://app.13.239.160.62.sslip.io,
Argo CD http://argocd.13.239.160.62.sslip.io, Grafana http://grafana.13.239.160.62.sslip.io

## Documentation

| Document | What it covers |
|---|---|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | How the system is built and why, with diagrams and trade-offs |
| [`docs/DEVOPS-WORKFLOW.md`](docs/DEVOPS-WORKFLOW.md) | CI pipeline, GitOps flow, promotion, rollback, configuration and secrets |
| [`docs/DEMO-GUIDE.md`](docs/DEMO-GUIDE.md) | The live demonstration step by step: who, what to do, what you should see, what to say |
| [`docs/SECURITY.md`](docs/SECURITY.md) | Security controls by layer, accepted findings and honest limitations |
| [`docs/INFRASTRUCTURE.md`](docs/INFRASTRUCTURE.md) | Terraform (AWS and local), state, capacity, cost, backups |
| [`docs/PROJECT-STRUCTURE.md`](docs/PROJECT-STRUCTURE.md) | What is in each of the three repositories |
| [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md) | Symptoms, causes and fixes |

## How a change reaches production

```mermaid
flowchart LR
  pr["Pull request"] --> ci["CI: tests, scans, build, integration"]
  ci -->|"merge to main"| img["Images in GHCR, tag = commit"]
  img --> dev["CI commits the tag to the dev overlay"]
  dev --> argodev["Argo CD deploys dev"]
  argodev --> promote["Promote workflow opens a prod pull request"]
  promote --> review["Review and merge"]
  review --> argoprod["Argo CD deploys prod"]
```

## Run it locally

With Docker:

```powershell
docker compose up --build
```

Open **http://localhost:8080**. API documentation: http://localhost:8080/api/docs

Without Docker (PostgreSQL installed locally, PowerShell):

```powershell
cd backend; npm ci; Copy-Item .env.example .env
node --env-file=.env node_modules/node-pg-migrate/bin/node-pg-migrate.js up -m migrations
node --env-file=.env scripts/seed.js
node --env-file=.env src/server.js          # API on http://localhost:4000
# second terminal
cd frontend; npm ci; npm run dev            # http://localhost:5173, /api is proxied to port 4000
```

Variables already set in your environment win over `.env`. If another project set `DATABASE_URL` globally, clear it
in that terminal first: `Remove-Item Env:DATABASE_URL`.

Demo logins (seeded automatically, local and dev only):

| Role | Email | Password |
|---|---|---|
| Admin | `admin@campusbites.local` | `Admin@12345` (local only; dev uses the Terraform admin password) |
| Student | `student@campusbites.local` | `Student@12345` |

Check that everything works end to end (Git Bash, or `& "C:\Program Files\Git\bin\bash.exe"` from PowerShell):
`bash scripts/smoke-test.sh http://localhost:8080`

## Features

- Register (creates the account only, then the user logs in), log in, log out, change password. Names accept letters and spaces only. Roles: student and admin.
- Guests (not logged in): can only browse and search the menu. A notice at the top of the menu invites them to log in or create an account.
- Students: build a cart, place an order with a note, follow its status, cancel while it is still `placed`.
- Admins (canteen staff): see all orders and move them through the workflow, add, edit and disable menu items, daily summary of orders and revenue. Admins cannot place orders.
- Prices are always calculated on the server. Passwords are hashed, sessions use an HttpOnly cookie, all input is validated.
- Operations: `/health`, `/ready`, `/metrics` (Prometheus: request duration by route and status, orders placed, failed logins, Node.js runtime), version and pod shown in the page footer.

## The CI pipeline (`.github/workflows/ci.yml`)

On every pull request and every push to `main`:

1. **Backend and frontend:** backend lint, tests (the backend runs against a real PostgreSQL, with a coverage report), production build, dependency audit.
2. **Security:** secret scan (Gitleaks), code analysis (Semgrep), dependency and configuration scan (Trivy), Dockerfile lint (Hadolint).
3. **Build:** builds both images with layer caching, refuses images that run as root, scans them with Trivy; on `main` pushes them to GHCR tagged with the commit.
4. **Integration:** validates `docker-compose.yml`, starts the whole stack, checks PostgreSQL (migrations, seeded data), container health, the smoke test and `/metrics`, and runs an OWASP ZAP scan (reported, not blocking).
5. **Deploy to dev (`main` only, after Build and Integration):** commits the new image tag to `campusbites-config`. Argo CD does the rest. CI never touches the cluster.

Reports are kept as artifacts on every run: coverage, frontend build, Trivy image reports, ZAP report, smoke test output, container logs.

Other workflows: **Load test** (`load-test.yml`, k6 against dev or prod). Promotion to prod is the **Promote dev to prod**
workflow of `campusbites-config`, which opens the prod pull request there.

## One-time setup

1. Three **public** repositories: `campusbites-app`, `campusbites-config`, `campusbites-infra`.
2. A token for CI: GitHub, Settings, Developer settings, Fine-grained tokens. Repository access: only `campusbites-config`.
   Permission: **Contents**, Read and write (nothing else). Save it in this repo as the Actions secret
   **`CONFIG_REPO_TOKEN`**. (The current one expires on 30 December 2026.)
3. After the first push to `main`, make both GHCR packages (`campusbites-backend`, `campusbites-frontend`) **Public**,
   otherwise the cluster cannot pull them.
4. In `campusbites-config`: Settings, Actions, General, enable **Allow GitHub Actions to create and approve pull requests**
   (the promotion workflow opens the prod pull request).
5. Protect `main` in all three repositories: require a pull request and passing checks. In `campusbites-config` also turn
   on "Require review from Code Owners" so prod changes need an approval. CI's dev commit needs to be allowed to bypass
   (or keep `main` of the config repo unprotected for pushes and rely on the review rule for the prod pull requests).

## Tests

```powershell
# backend (needs PostgreSQL with a database whose name contains "test")
cd backend
$env:TEST_DATABASE_URL = 'postgres://campusbites:campusbites@localhost:5432/campusbites_test'
npm ci; npm run lint; npm test

# frontend
cd frontend
npm ci; npm test; npm run build
```
