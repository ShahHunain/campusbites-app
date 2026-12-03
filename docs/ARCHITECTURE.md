# Architecture

CampusBites is a canteen pre-ordering web application. This document explains how it is built, where it runs, and how code reaches the running system.

## 1. The big picture

```mermaid
flowchart LR
  browser([Browser]) --> traefik[Traefik ingress]
  subgraph AWS["AWS EC2 server (ap-southeast-2) running k3s"]
    traefik --> fe["frontend: nginx"]
    fe -->|"/api"| be["backend: Express API"]
    be --> db[("PostgreSQL 16, persistent volume")]
    exp["postgres-exporter"] --> db
    argo["Argo CD"]
    subgraph MON["monitoring namespace"]
      prom["Prometheus"] --> graf["Grafana"]
    end
    prom -->|scrapes /metrics| be
    prom --> exp
    prom --> argo
    traefik --> graf
    traefik --> argo
  end
  dev([Developer]) --> appRepo["GitHub: campusbites-app"]
  appRepo --> ci["GitHub Actions CI"]
  ci --> ghcr[("GHCR: images tagged with the commit")]
  ci -->|"commit new tag (dev)"| cfgRepo["GitHub: campusbites-config"]
  ci -->|"pull request (prod)"| cfgRepo
  argo -->|"pulls desired state"| cfgRepo
  argo -->|"applies"| be
  AWS -. "k3s pulls the images" .-> ghcr
  tf["Terraform: campusbites-infra"] --> AWS
```

Three repositories, three responsibilities:

| Repository | Holds | Changed by |
|---|---|---|
| `campusbites-app` | Application source, tests, Dockerfiles, CI and promotion workflows, documentation | Developers (pull requests) |
| `campusbites-config` | The desired state of the cluster: Kubernetes manifests, Kustomize overlays, Argo CD projects and applications, monitoring | CI (dev image tag) and reviewed pull requests (prod, platform) |
| `campusbites-infra` | Terraform: the AWS server (and a free local kind cluster), bootstrap of Kubernetes and Argo CD | A person running Terraform on purpose |

## 2. What runs inside the cluster

| Component | What it is | Notes |
|---|---|---|
| Traefik | Ingress controller (bundled with k3s) | Routes `dev.`, `app.`, `argocd.` and `grafana.<ip>.sslip.io` |
| frontend | nginx serving the React build, proxying `/api` to the backend | Non-root (uid 101), port 8080 |
| backend | Node.js and Express REST API | Port 4000; `/health`, `/ready`, `/metrics`, `/api/docs` |
| postgres | PostgreSQL 16.16 StatefulSet with a 2 GB volume | Runs as the non-root `postgres` user (uid 70); reachable only from the backend, the jobs and the exporter |
| postgres-exporter | Database metrics for Prometheus (`pg_up`, connections, size) | Read-only, non-root |
| migrate job | Applies database migrations and seeds data | Argo CD Sync hook: runs on every sync, before the new backend starts |
| backup CronJob | Daily database dump (02:00), 7 days kept | See `INFRASTRUCTURE.md` |
| LimitRange, ResourceQuota | Default container limits and a budget per environment | One environment cannot starve the other |
| NetworkPolicies | Deny everything, then allow only the needed paths | Enforced by k3s |
| Argo CD | Keeps the cluster equal to the config repo | Namespace `argocd`, two AppProjects |
| Prometheus, Grafana, kube-state-metrics, node-exporter | Monitoring (kube-prometheus-stack, deployed by Argo CD) | Namespace `monitoring`; 2 dashboards and 7 alert rules as code |

Namespaces: `campusbites-dev`, `campusbites-prod` (Pod Security level `restricted`), `argocd`, `monitoring`, `kube-system`.

## 3. Request flow for a user

1. The browser opens `http://app.<server-ip>.sslip.io`.
2. Traefik forwards the request to the `frontend` service (allowed by a network policy from `kube-system` only).
3. nginx serves the React page. Calls to `/api/...` are proxied to the `backend` service, so the browser only ever talks to one address.
4. The backend checks the session cookie, validates the input, and talks to PostgreSQL. Each request is timed for the `http_request_duration_seconds` metric.

## 4. How a release is applied (sync waves)

Argo CD applies resources in ordered waves and waits for each wave to be healthy before starting the next:

| Wave | Resources | Why |
|---|---|---|
| -1 | Argo CD projects (root application) | The projects must exist before the applications that use them |
| 0 | LimitRange, ResourceQuota, network policies, database | Rules first, then the database |
| 1 | Migration job (Sync hook) | The schema is updated once, before any new backend starts |
| 2 | Backend, frontend, exporter, backup CronJob | Application pods start against the updated schema |
| 3 | Ingress | Traffic is only sent once everything behind it is healthy |
| 4 | Autoscalers, disruption budgets (prod) | Added last, on top of running deployments |

The root application syncs the projects (wave -1), the two app environments (wave 0) and then monitoring (wave 1).

## 5. Environments

| | Development | Production |
|---|---|---|
| Namespace | `campusbites-dev` | `campusbites-prod` |
| Address | `dev.<ip>.sslip.io` | `app.<ip>.sslip.io` |
| Replicas | 1 each (changeable in Git) | Backend 2 to 4 and frontend 2 to 3, by autoscalers at 60% / 70% CPU |
| Resources | Smaller requests (backend 50m CPU, 96 MiB) | Backend 100m CPU, 128 MiB, limit 500m, 384 MiB |
| Demo accounts | Yes | No |
| How it changes | CI commits the new image tag automatically | A reviewed pull request changes the tag |
| Extras | | Disruption budgets keep at least one pod running; larger quota |

## 6. Key decisions and trade-offs

| Decision | Why | Trade-off to be honest about |
|---|---|---|
| k3s on one AWS server instead of EKS | EKS has a fixed monthly fee per cluster before any servers; k3s fits a student budget | One server means no high availability |
| One cluster with two namespaces | Cheap and simple to demonstrate | Weaker isolation than separate clusters; reduced by AppProjects, quotas and network policies |
| Argo CD (pull-based GitOps) | The cluster pulls its own state, so CI never holds cluster credentials and cannot deploy directly | Changes appear after the next Git check (30 seconds here) |
| App of apps with AppProjects | One root application created by Terraform; everything else is in Git, with least-privilege projects | One more level to understand |
| Kustomize instead of Helm for the app | Plain YAML, easy to read, overlays map directly to environments | Fewer features than Helm (Helm is used for the monitoring chart) |
| PostgreSQL inside the cluster | Free and simple | Single replica, backups on the same disk; production would use a managed database |
| Terraform generates secrets and injects them at bootstrap | Nothing secret in Git | The Terraform state file contains the secrets, so it must be protected |
| Grafana password generated inside the cluster | Nobody has to create or share a secret by hand | Read it with `kubectl` on the server |
| Monitoring sized for one node | No Alertmanager, 3 days of metrics, no persistent Grafana storage | Alerts are visible in Prometheus and Grafana but not sent anywhere; dashboards come back from Git after a restart |
| End-to-end tests on a throwaway kind cluster in GitHub Actions | Every config change is deployed by a real Argo CD before it reaches AWS, for free | kind does not enforce network policies, so those are tested only on k3s |
| `sslip.io` addresses | No domain name needed | HTTP only; no certificates |
| CI updates dev automatically, prod needs a pull request | Fast feedback in dev, a human decision for prod | Promotion takes an extra step |

## 7. Reconciliation loop

```mermaid
flowchart TD
  git["Desired state in Git (campusbites-config)"] --> cmp{"Does the cluster match Git?"}
  live["Live state in the cluster"] --> cmp
  cmp -->|"yes"| ok["Synced and Healthy: do nothing"]
  cmp -->|"no"| drift["OutOfSync: drift detected"]
  drift --> heal["Automatic sync (self-heal, prune)"]
  heal --> waves["Apply in sync waves, run the migration hook"]
  waves --> live
  ok --> wait["Every 30 seconds, or at once on a Git change or a cluster event"]
  wait --> cmp
```

Argo CD watches the cluster as well as Git: a manual change such as deleting a deployment is noticed within seconds and
reverted, without waiting for the 30-second Git check.
