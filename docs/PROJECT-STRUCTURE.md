# Project structure

Three repositories, kept apart on purpose: application code, desired cluster state, and infrastructure change at
different speeds and need different reviewers.

```mermaid
flowchart LR
  app["campusbites-app: code, tests, CI"] -->|"image tag commit / promotion PR"| cfg["campusbites-config: desired state"]
  infra["campusbites-infra: Terraform"] -->|"installs Argo CD and the root app"| cluster["Kubernetes"]
  cfg -->|"Argo CD pulls"| cluster
```

## campusbites-app

```
.github/workflows/
  ci.yml                     Tests, security scans, image build, integration test, deploy-to-dev commit
  promote.yml                Opens the dev-to-prod pull request in campusbites-config
  load-test.yml              k6 load test against dev or prod (autoscaling demo)
.gitleaks.toml               Secret-scanner rules (allows only the documented demo credentials)
.trivyignore                 Reviewed, unfixable base-image CVEs (with reasons and a review date)
docker-compose.yml           Local stack: database, migrations, backend, frontend
backend/
  src/                       Express API (app, auth, config, metrics, routes/)
  migrations/                Versioned, reversible database migrations
  scripts/seed.js            Idempotent demo data and the first admin account
  tests/                     39 tests against a real PostgreSQL
  openapi.yaml               API documentation (served at /api/docs)
  .env.example               Settings for running the API outside Docker
  Dockerfile                 Multi-stage, non-root image with a health check
frontend/
  src/                       React pages (menu, orders, admin, login, account) and 10 tests
  nginx.conf                 Serves the app and proxies /api to the backend
  Dockerfile                 Multi-stage build, non-root nginx with a health check
loadtest/k6-load.js          Read-only load test (menu and info endpoints)
scripts/
  smoke-test.sh              End-to-end check of any running environment (read-only mode for prod)
  demo/insecure-pr.ps1       Creates a pull request that CI must block (demo)
docs/                        This documentation
```

## campusbites-config

```
argocd/
  apps/                      For the AWS cluster (found by the root application):
    projects.yaml              AppProjects "campusbites" and "platform" (least privilege)
    campusbites-dev.yaml       Application for dev (auto-sync, self-heal, prune)
    campusbites-prod.yaml      Application for prod (ignores replica counts owned by the autoscalers)
    monitoring.yaml            Application for kube-prometheus-stack + platform/monitoring
  local/                     The same, for a local kind cluster (*.127.0.0.1.sslip.io)
apps/campusbites/
  base/                      Everything the app needs
    policies.yaml              LimitRange and ResourceQuota
    networkpolicy.yaml         Who may talk to whom
    postgres.yaml              Database StatefulSet (non-root) and Service
    postgres-exporter.yaml     Database metrics for Prometheus
    migrate-job.yaml           Migration and seed job (Sync hook, wave 1)
    backend.yaml               Backend Deployment and Service
    frontend.yaml              Frontend Deployment and Service
    backup.yaml                Daily database backup CronJob
    ingress.yaml               Public entry point (host replaced per environment)
  overlays/dev/              1 replica, demo users, smaller requests, image tags updated by CI
  overlays/prod/             Autoscalers, disruption budgets, larger requests and quota, tags changed by pull request
  ops/restore-drill-job.yaml Manual restore drill (not synced by Argo CD)
platform/monitoring/         Dashboards (JSON), ServiceMonitors, alert rules, Grafana ingress, Grafana password job
scripts/
  smoke-test.sh              Same smoke test as the app repo
  doctor.sh                  Read-only health report, run on the server
  unstick.sh                 Clears a sync stuck on an old migration job
  configure.sh               Writes a new server IP into every address
  generate-dashboards.py     Generates the two Grafana dashboards
  e2e/                       Helpers of the end-to-end workflow (kind config, root app, waits, tests)
.github/
  workflows/validate.yml     Builds and validates every Kustomize target (kubeconform, CRDs included)
  workflows/gitops-e2e.yml   Deploys the pull request with Argo CD on a kind cluster and tests it
  CODEOWNERS                 Reviewers for prod, Argo CD and platform changes
```

## campusbites-infra

```
versions.tf                  Terraform and provider versions (AWS module)
variables.tf                 Inputs (region, server size, SSH key, repo URL, admin password)
main.tf                      Server, firewall, key pair, Elastic IP, generated secrets
outputs.tf                   Server address, URLs, password commands
bootstrap.sh.tftpl           First boot: k3s, namespaces with Pod Security, secrets, Argo CD, root application
terraform.tfvars.example     Template for your own (private) settings
local-kind/                  Second root module: the same platform on a local kind cluster
  main.tf                      kind cluster, Traefik, metrics-server, namespaces, secrets, Argo CD, root app
  variables.tf, outputs.tf, versions.tf
  values/                      Helm values for Traefik, metrics-server, Argo CD and the root application
.github/workflows/terraform.yml  fmt, validate, Checkov; apply + test + destroy of local-kind
```
