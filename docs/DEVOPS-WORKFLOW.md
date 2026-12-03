# DevOps workflow: CI, GitOps and promotion

## 1. The CI pipeline (`campusbites-app/.github/workflows/ci.yml`)

```mermaid
flowchart LR
  trigger["Pull request, or push to main"] --> be["Backend: lint, 39 tests with real PostgreSQL, coverage, audit"]
  trigger --> fe["Frontend: 10 tests, build, audit"]
  trigger --> sec["Security: Gitleaks, Semgrep, Trivy fs, Hadolint"]
  be --> build["Build both images, refuse root, Trivy image scan"]
  fe --> build
  sec --> build
  be --> int["Integration: compose config, whole stack, PostgreSQL check, smoke test, /metrics, ZAP"]
  fe --> int
  build --> push["Push images to GHCR, tag = commit (main only)"]
  push --> deploy["Commit the new tag to the dev overlay (main only)"]
  int --> deploy
```

| Job | What it checks | Blocks? |
|---|---|---|
| Backend | Lint, 39 tests against a real PostgreSQL 16.16, coverage report (artifact), dependency audit (high and critical) | Yes |
| Frontend | 10 tests, production build (artifact), dependency audit | Yes |
| Security | Secrets in every commit (Gitleaks), code (Semgrep), dependencies and configuration (Trivy), Dockerfiles (Hadolint) | Yes |
| Build | Builds both images with layer caching, checks they do not run as root, Trivy scan (high and critical), full report as artifact; pushes on `main` | Yes |
| Integration | Validates `docker-compose.yml`, starts the stack, checks PostgreSQL (`pg_isready`, migrations table, seeded menu), container health, the smoke test, the `/metrics` endpoint | Yes |
| OWASP ZAP (inside Integration) | Baseline scan of the running site, report and summary as artifacts | No: reported only |
| Deploy to dev | Only on `main`, only when Build **and** Integration passed: writes the new image tag into `campusbites-config` | Runs last |

Images are tagged with the short Git commit ID (for example `a1b2c3d`), never `latest`, so every running version can be traced to an exact commit. The backend reports that ID in `/api/info` and the page footer.

**CI never deploys.** It has no cluster credentials and never runs `kubectl`. Its only output is a commit in the dev overlay of the config repo, made with a fine-grained token that can reach only `campusbites-config` (Contents permission only). Prod changes are pull requests.

Other workflows:

| Repository | Workflow | Purpose |
|---|---|---|
| app | `load-test.yml` | Runs the k6 load test against dev or prod from a GitHub runner (autoscaling demo) |
| config | `promote.yml` | Run by hand: opens the dev-to-prod pull request and starts its checks |
| config | `validate.yml` | Builds every Kustomize target and validates every object for Kubernetes 1.36, CRDs included |
| config | `gitops-e2e.yml` | Deploys the pull request with Argo CD on a throwaway kind cluster, then smoke, self-healing and monitoring tests |
| infra | `terraform.yml` | `fmt`, `validate`, Checkov, and a real `terraform apply` of the local kind module followed by `destroy` |

## 2. The GitOps flow

```mermaid
sequenceDiagram
  actor Dev as Developer
  participant App as App repo
  participant CI as GitHub Actions
  participant Reg as GHCR
  participant Cfg as Config repo
  participant Argo as Argo CD
  participant K8s as Cluster
  Dev->>App: merge pull request
  App->>CI: start pipeline
  CI->>CI: test, scan, build, integration test
  CI->>Reg: push images tagged with the commit
  CI->>Cfg: commit the new tag to the dev overlay
  loop every 30 seconds
    Argo->>Cfg: look for changes
  end
  Argo->>K8s: quota, policies, database, migration hook, backend, frontend, ingress
  K8s->>Reg: pull the new images
  Argo-->>Dev: Synced and Healthy (UI, Grafana GitOps dashboard)
```

Every Argo CD application uses automatic sync with **prune** (removes what was deleted from Git) and **self-heal**
(reverts manual changes made in the cluster). Retries back off up to 3 minutes (5 for monitoring).

## 3. Promotion from dev to prod

```mermaid
flowchart LR
  devdep["Argo CD deploys dev"] --> verify{"Verified in dev? Smoke test passes"}
  verify -->|"yes"| promote["Actions: Promote dev to prod (config repo)"]
  promote --> pr["Pull request in campusbites-config copies the dev tag into the prod overlay"]
  pr --> checks["validate.yml and gitops-e2e.yml run on the pull request"]
  checks --> review{"Reviewed and approved? (CODEOWNERS)"}
  review -->|"merge"| proddep["Argo CD deploys prod"]
  review -->|"close"| stay["Prod is unchanged"]
  verify -->|"no"| fix["Fix in the app repo and repeat"]
```

Prod never receives a change automatically. `promote.yml` (config repo) checks that the images exist in the registry, then opens a
pull request whose description links the code changes of the release, and starts the validation and end-to-end checks
on it. The pull request is opened by `github-actions[bot]`, so a code owner can approve it. Merging it is the release and the pull request
is the approval record. To require an approval, turn on branch protection for `main` in `campusbites-config` with
"Require review from Code Owners" (`.github/CODEOWNERS` names the reviewers of the prod overlay).

## 4. Rollback

Rolling back is a Git operation: revert the commit that changed the image tag and push (prod: through a pull request).

```powershell
git revert --no-edit <commit>
git push
```

Argo CD sees the new commit and restores the previous version. The history in Git is the audit trail. Argo CD also
keeps the last 10 synced revisions (History and Rollback in the UI), but with automatic sync on, Git stays the way to roll back.
**Note:** a rollback restores the application version but does not undo database migrations. Our migrations only add
things (for example a new column), so the previous version keeps working.

## 5. Configuration and secrets

| What | Where it lives | How it reaches the cluster |
|---|---|---|
| Non-secret settings (environment name, log level, proxy count) | ConfigMap generated by the Kustomize overlay | Argo CD. A changed value changes the ConfigMap name, which restarts the pods with a rolling update |
| App secrets (database password, signing key, admin password) | Created by Terraform at bootstrap, stored only in the cluster | Never in Git |
| Grafana admin password | Generated inside the cluster by a one-time Argo CD PreSync job | Never in Git |
| Image tags | `images:` section of each overlay | CI (dev) or promotion pull request (prod) |
| Replicas, resources, quotas, autoscaler limits | Overlays and `base/policies.yaml` | Pull request in the config repo |
| Dashboards, scrape targets, alert rules | `platform/monitoring/` | Pull request in the config repo |

## 6. Working rules for the team

- Nobody pushes directly to `main`. Every change is a pull request with one reviewer and green checks.
- Every task is a GitHub issue on the project board.
- Image tags are never edited by hand, except through the promotion pull request or a rollback revert.
- Nobody runs `kubectl apply` against the cluster. `kubectl` on the server is for looking, and for the demo scenarios.
