# Project structure

Three repositories, kept apart on purpose: application code, desired cluster state, and infrastructure change at different speeds and need different reviewers.

## campusbites-app

```
.github/workflows/ci.yml     CI pipeline: tests, security scans, image build, deploy-to-dev trigger
.gitleaks.toml               Secret-scanner rules (allows only the documented demo credentials)
docker-compose.yml           Local stack: database, migrations, backend, frontend
backend/
  src/                       Express API (app, auth, config, metrics, routes/)
  migrations/                Versioned, reversible database migrations
  scripts/seed.js            Idempotent demo data and the first admin account
  tests/                     39 tests against a real PostgreSQL
  openapi.yaml               API documentation (served at /api/docs)
  Dockerfile                 Multi-stage, non-root image
frontend/
  src/                       React pages (menu, orders, admin, login, account) and 10 tests
  nginx.conf                 Serves the app and proxies /api to the backend
  Dockerfile                 Multi-stage build, non-root nginx
scripts/smoke-test.sh        End-to-end check of any running environment
docs/                        This documentation
```

## campusbites-config

```
argocd/apps/                 One Argo CD Application per environment (found by the root application)
apps/campusbites/
  base/                      Everything the app needs
    postgres.yaml            Database StatefulSet and Service
    migrate-job.yaml         Migration job (Argo CD sync wave 1)
    backend.yaml             Backend Deployment and Service
    frontend.yaml            Frontend Deployment and Service
    backup.yaml              Daily database backup CronJob
    ingress.yaml             Public entry point (host replaced per environment)
    networkpolicy.yaml       Who may talk to whom
  overlays/dev/              Dev settings: 1 replica, demo users, image tags updated by CI
  overlays/prod/             Prod settings: 2 replicas, autoscaler, disruption budgets, tags changed by pull request
  ops/restore-drill-job.yaml Manual restore drill (not synced by Argo CD)
scripts/configure.sh         Fills in the server IP address
.github/workflows/           validate.yml (build and check manifests), promote.yml (dev to prod pull request)
```

## campusbites-infra

```
versions.tf                  Terraform and provider versions
variables.tf                 Inputs (region, server size, SSH key, repo URL, admin password)
main.tf                      Server, firewall, key pair, Elastic IP, generated secrets
outputs.tf                   Server address and the dev, prod and Argo CD URLs
bootstrap.sh.tftpl           What the server does on first boot (k3s, Argo CD, secrets, root application)
terraform.tfvars.example     Template for your own (private) settings
.github/workflows/           terraform.yml (format, validate, security scan)
```
