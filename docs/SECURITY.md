# Security

Security is applied in five layers. Each control below says where it lives, so you can show it.

```mermaid
flowchart LR
  code["Code: validation, hashing, roles"] --> pipe["Pipeline: Gitleaks, Semgrep, Trivy, Hadolint, npm audit, ZAP"]
  pipe --> image["Images: non-root, minimal, scanned, tagged by commit"]
  image --> k8s["Cluster: Pod Security restricted, network policies, quotas, AppProjects"]
  k8s --> infra["Infrastructure: 2 open ports, keys only, IMDSv2, encrypted disk, secrets outside Git"]
```

## Application

| Control | Where |
|---|---|
| Passwords hashed with bcrypt, never logged or returned | `backend/src/routes/auth.js` |
| Session in an HttpOnly, SameSite=Lax cookie (signed token, 8 hours) | `backend/src/auth.js` |
| Role checks on every protected route; the role is never taken from a request | `backend/src/auth.js`, routes |
| Students cannot see other students' orders (404, no hint it exists) | `backend/src/routes/orders.js` |
| Prices always come from the database, never from the browser | `backend/src/routes/orders.js` |
| All input validated with schemas; all SQL parameterized | `backend/src/validate.js`, routes |
| Login and registration rate limited; correct client address behind the proxies | `backend/src/routes/auth.js`, `TRUST_PROXY` |
| Security headers on the API (helmet) and the frontend (nginx) | `backend/src/app.js`, `frontend/nginx.conf` |
| The API refuses to start in production without a strong signing secret | `backend/src/config.js` |

## Pipeline

| Control | Tool | Blocks? |
|---|---|---|
| Leaked secrets in any commit of the branch | Gitleaks (`.gitleaks.toml` allows only the documented demo credentials) | Yes |
| Insecure code patterns | Semgrep (JavaScript, Node.js and secrets rule sets) | Yes, on errors |
| Vulnerable dependencies and risky configuration | Trivy (filesystem) and `npm audit` (high and critical) | Yes |
| Dockerfile mistakes | Hadolint | Yes, on errors |
| Vulnerabilities in the finished images | Trivy (images, high and critical, fixable) | Yes, before anything is pushed |
| Images that run as root | Check in the build job | Yes |
| Running application attacked from outside | OWASP ZAP baseline scan | No, reported (artifact and summary) |
| Immutable, traceable versions | Images tagged with the commit ID, OCI labels with the revision | |
| CI cannot reach the cluster | No kubeconfig anywhere in CI; Argo CD pulls | |
| Least-privilege tokens | `GITHUB_TOKEN` is read-only by default (`packages: write` only in the build job); `CONFIG_REPO_TOKEN` is fine-grained, limited to `campusbites-config` | |

Demonstration: `scripts/demo/insecure-pr.ps1` creates a pull request with a fake hard-coded key or a vulnerable
dependency, and CI blocks it.

### Accepted findings (reviewed)

| Finding | Why it is accepted | Review again |
|---|---|---|
| `.trivyignore`: nginx and OpenSSL CVEs in the Alpine base images | No fixed package in Alpine yet; the affected features (TLS, HTTP/2, QUIC) are not used | When Alpine ships the fix |
| `npm audit`: 2 moderate (glob, minimatch) inside `node-pg-migrate` | Used only by the migration job with fixed file patterns, never with user input; no non-breaking fix available | When node-pg-migrate updates |
| OWASP ZAP baseline warnings (for example missing Content-Security-Policy) | Reported, not blocking; see the ZAP report artifact | Next iteration |

## Kubernetes

| Control | Where |
|---|---|
| Pod Security Admission level **restricted** enforced on both app namespaces | Namespace labels (Terraform bootstrap, `local-kind`) |
| Every container non-root (the database runs as uid 70), no privilege escalation, all capabilities dropped, seccomp RuntimeDefault, read-only filesystem where possible | Pod specs in `campusbites-config/apps/campusbites/base` |
| Pods do not receive a Kubernetes API token (`automountServiceAccountToken: false`) | Same |
| Network policies: deny by default; only ingress controller to frontend, frontend and Prometheus to backend, backend and jobs to the database, Prometheus to the exporter | `base/networkpolicy.yaml` |
| The database is not exposed outside the cluster | No ingress, no NodePort, quota forbids NodePorts and load balancers |
| Requests and limits on every container, defaults for any that forget | Pod specs, `base/policies.yaml` (LimitRange) |
| A budget per environment, so dev cannot starve prod | `base/policies.yaml` (ResourceQuota) |
| Argo CD projects: the app project may only deploy this repo into the two app namespaces, with no cluster-wide objects and no RBAC or service accounts | `argocd/apps/projects.yaml` |
| Prod changes need an approved pull request | `.github/CODEOWNERS` in the config repo + branch protection |
| Secrets are not in Git | Created by Terraform (app) or generated in the cluster (Grafana) |
| Prometheus is not published; Grafana requires a login, sign-up and anonymous access are off | `platform/monitoring` |

## Infrastructure

| Control | Where |
|---|---|
| Only ports 80 and 22 are open; SSH accepts keys only | `campusbites-infra/main.tf` |
| IMDSv2 required, encrypted disk | `campusbites-infra/main.tf` |
| Terraform runs under a dedicated IAM user, not the root account | Infra README |
| State, variables and plan files never committed | `campusbites-infra/.gitignore` |
| No password in the bootstrap log; the log is readable by root only | `bootstrap.sh.tftpl` |
| Billing alert and teardown procedure | `INFRASTRUCTURE.md` |

## Known limitations (be open about these)

- **No HTTPS.** Traffic and cookies are not encrypted in transit, and the cookie is not marked Secure. A real deployment needs a domain and a certificate manager.
- **Stateless sessions.** Logging out clears the cookie, but a stolen token stays valid until it expires (8 hours). Changing a password does not end other sessions.
- **One database copy.** Backups live on the same disk as the database.
- **SSH is open to the internet by default** (keys only). It should be limited to the team's addresses with `ssh_allowed_cidrs`.
- **Secrets travel in EC2 user data** and are stored in the Terraform state; anyone with SSH access to the server can read them.
- **Demo credentials** exist in local and dev environments only; prod has none.
- **Alerts are not delivered** anywhere (no Alertmanager); they are visible in Grafana.
- **The CI token** (`CONFIG_REPO_TOKEN`) expires on 30 December 2026. Create a new one before then, with the same narrow scope.
