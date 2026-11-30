# campusbites-app

CampusBites is a canteen pre-ordering web app: students browse the menu and order ahead, canteen staff manage the menu
and move orders through preparing, ready and collected. It is the showcase application for an Applied DevOps (GitOps) project.

```
backend/    Node.js + Express REST API, PostgreSQL, migrations, 39 tests
frontend/   React web app served by nginx, 10 tests
scripts/    smoke-test.sh: end-to-end check of any running environment
.github/    CI pipeline (tests, security scans, image build, deploy to dev)
```

## Documentation

| Document | What it covers |
|---|---|
| `docs/ARCHITECTURE.md` | How the system is built and why, with diagrams |
| `docs/DEVOPS-WORKFLOW.md` | The CI pipeline, GitOps flow, promotion and rollback |
| `docs/DEMO-GUIDE.md` | The step-by-step live demonstration (five GitOps scenarios) |
| `docs/SECURITY.md` | Security controls by layer, and honest limitations |
| `docs/INFRASTRUCTURE.md` | Terraform, state, cost, teardown, backups |
| `docs/PROJECT-STRUCTURE.md` | What is in each of the three repositories |
| `docs/TROUBLESHOOTING.md` | Common problems and fixes |

Related repositories: `campusbites-config` (what runs on the cluster, watched by Argo CD) and `campusbites-infra` (Terraform for AWS).

## Run it locally

```bash
docker compose up --build
```

Open **http://localhost:8080**. API documentation: http://localhost:8080/api/docs

Demo logins (seeded automatically, local and dev only):

| Role | Email | Password |
|---|---|---|
| Admin | `admin@campusbites.local` | `Admin@12345` |
| Student | `student@campusbites.local` | `Student@12345` |

Check that everything works end to end: `./scripts/smoke-test.sh http://localhost:8080`

## Features

- Register (creates the account only, then the user logs in), log in, log out, change password. Names accept letters and spaces only. Roles: student and admin.
- Guests (not logged in): can only browse and search the menu. A notice at the top of the menu invites them to log in or create an account.
- Students: build a cart, place an order with a note, follow its status, cancel while it is still `placed`.
- Admins (canteen staff): see all orders and move them through the workflow, add, edit and disable menu items, daily summary of orders and revenue. Admins cannot place orders.
- Prices are always calculated on the server. Passwords are hashed, sessions use an HttpOnly cookie, all input is validated.
- Operations: `/health`, `/ready`, `/metrics` (Prometheus), version and pod shown in the page footer.

## The CI pipeline (`.github/workflows/ci.yml`)

On every pull request and every push to `main`:

1. **Backend and frontend:** lint, tests (the backend runs against a real PostgreSQL), dependency audit.
2. **Security:** secret scan (Gitleaks), code analysis (Semgrep), dependency and configuration scan (Trivy), Dockerfile lint (Hadolint).
3. **Build:** builds both images, scans them with Trivy, and on `main` pushes them to GitHub Container Registry tagged with the commit.
4. **Stack test:** starts the full stack with Docker Compose, runs the smoke test and an OWASP ZAP scan (report saved as an artifact).
5. **Deploy to dev (`main` only):** commits the new image tags to `campusbites-config`. Argo CD does the rest.

## One-time setup (about 15 minutes)

1. Create three **public** repositories under your account: `campusbites-app` (this folder), `campusbites-config`, `campusbites-infra`.
2. Create a token so CI can update the config repo: GitHub, Settings, Developer settings, Personal access tokens, Fine-grained tokens.
   Repository access: only `campusbites-config`. Permission: **Contents, Read and write**.
   Save it in this repo as an Actions secret named **`CONFIG_REPO_TOKEN`** (Settings, Secrets and variables, Actions).
3. In `campusbites-config`: Settings, Actions, General, enable **Allow GitHub Actions to create and approve pull requests** (used by the promote-to-prod workflow).
4. Push this repo to `main`. When CI has pushed the images, open your profile, Packages, and make both packages (`campusbites-backend`, `campusbites-frontend`) **Public**,
   otherwise the cluster cannot pull them.
5. Recommended: protect `main` (require a pull request and passing checks) so every change is reviewed. That is also your evidence for the process slides.

## Tests

```bash
# backend (needs a local PostgreSQL with a database whose name contains "test")
cd backend && export TEST_DATABASE_URL=postgres://campusbites:campusbites@localhost:5432/campusbites_test
npm ci && npm test && npm run lint

# frontend
cd frontend && npm ci && npm test && npm run build
```
