# Architecture

CampusBites is a canteen pre-ordering web application. This document explains how it is built, where it runs, and how code reaches the running system.

## 1. The big picture

```mermaid
flowchart LR
  browser([Browser]) --> traefik[Traefik ingress]
  subgraph AWS["AWS server running k3s (Kubernetes)"]
    traefik --> fe["frontend: nginx"]
    fe -->|"/api"| be["backend: Express API"]
    be --> db[("PostgreSQL with a persistent volume")]
    argo["Argo CD"]
    mon["Monitoring: Prometheus and Grafana (added in the monitoring step)"]
  end
  dev([Developer]) --> appRepo["GitHub: campusbites-app"]
  appRepo --> ci["GitHub Actions CI"]
  ci --> ghcr[("GHCR: container images")]
  ci --> cfgRepo["GitHub: campusbites-config"]
  cfgRepo --> argo
  argo -->|"syncs"| be
  tf["Terraform: campusbites-infra"] --> AWS
```

Three repositories, three responsibilities:

| Repository | Holds | Changed by |
|---|---|---|
| `campusbites-app` | Application source, tests, Dockerfiles, CI pipeline, documentation | Developers (pull requests) |
| `campusbites-config` | The desired state of the cluster (Kubernetes manifests, Kustomize overlays, Argo CD applications) | CI (dev image tag) and reviewed pull requests (prod) |
| `campusbites-infra` | Terraform that creates the AWS server and bootstraps Kubernetes and Argo CD | A person running Terraform on purpose |

## 2. What runs inside the cluster

| Component | What it is | Notes |
|---|---|---|
| Traefik | Ingress controller (bundled with k3s) | Routes `dev.<ip>.sslip.io` and `app.<ip>.sslip.io` to the right frontend |
| frontend | nginx serving the React build, proxying `/api` to the backend | Non-root, listens on port 8080 |
| backend | Node.js and Express REST API | Port 4000; `/health`, `/ready`, `/metrics`, `/api/docs` |
| postgres | PostgreSQL 16 StatefulSet with a 2 GB volume | Only reachable from the backend, the migration job and the backup jobs |
| migrate job | Applies database migrations and seeds data | Runs once per release, before the new backend starts |
| backup CronJob | Daily database dump (02:00) | See `INFRASTRUCTURE.md` for what it does and does not protect against |
| Argo CD | Keeps the cluster equal to the config repo | Namespace `argocd` |

Namespaces: `campusbites-dev`, `campusbites-prod`, `argocd`, `kube-system` (Traefik, metrics-server).

## 3. Request flow for a user

1. The browser opens `http://app.<server-ip>.sslip.io`.
2. Traefik forwards the request to the `frontend` service.
3. nginx serves the React page. Calls to `/api/...` are proxied to the `backend` service, so the browser only ever talks to one address (no cross-site settings are needed).
4. The backend checks the session cookie, validates the input, and talks to PostgreSQL.

## 4. How a release is applied (sync waves)

Argo CD applies resources in ordered waves and waits for each wave to be healthy before starting the next:

| Wave | Resources | Why |
|---|---|---|
| 0 | Database (StatefulSet, Service), network policies | The database must exist first |
| 1 | Migration job (a hook that runs on every sync) | Schema is updated once, before any new backend starts |
| 2 | Backend, frontend, backup CronJob | Application pods start against the updated schema |
| 3 | Ingress | Traffic is only sent once everything behind it is healthy |

## 5. Environments

| | Development | Production |
|---|---|---|
| Namespace | `campusbites-dev` | `campusbites-prod` |
| Address | `dev.<ip>.sslip.io` | `app.<ip>.sslip.io` |
| Replicas | 1 each (changeable in Git) | 2 each, backend autoscales from 2 to 4 at 60% CPU |
| Demo accounts | Yes | No |
| How it changes | CI commits the new image tag automatically | A reviewed pull request changes the tag |
| Extras | | Disruption budgets keep at least one pod running |

## 6. Key decisions and trade-offs

| Decision | Why | Trade-off to be honest about |
|---|---|---|
| k3s on one AWS server instead of EKS | EKS has a fixed monthly fee per cluster (about 73 dollars at the time of writing) before any servers; k3s fits a student budget | One server means no high availability |
| One cluster with two namespaces | Cheap and simple to demonstrate | Weaker isolation than separate clusters |
| Argo CD (pull-based GitOps) | The cluster pulls its own state, so CI never holds cluster credentials and cannot deploy directly | Changes appear after the next Git check (30 seconds here) |
| Kustomize instead of Helm | Plain YAML, easy to read, overlays map directly to environments | Fewer features than Helm |
| PostgreSQL inside the cluster | Free and simple | Single replica, backups on the same disk; production would use a managed database |
| Terraform generates secrets and injects them at bootstrap | Nothing secret in Git | The Terraform state file contains the secrets, so it must be protected |
| `sslip.io` addresses | No domain name needed | HTTP only; no certificates |
| CI updates dev automatically, prod needs a pull request | Fast feedback in dev, a human decision for prod | Promotion takes an extra step |

## 7. Reconciliation loop

```mermaid
flowchart TD
  git["Desired state in Git"] --> cmp{"Does the cluster match Git?"}
  live["Live state in the cluster"] --> cmp
  cmp -->|"yes"| ok["Synced and Healthy: do nothing"]
  cmp -->|"no"| drift["OutOfSync: drift detected"]
  drift --> heal["Automatic sync with self-heal and prune"]
  heal --> apply["Apply the Git version to the cluster"]
  apply --> live
  ok --> wait["Wait, then check again"]
  wait --> cmp
```
