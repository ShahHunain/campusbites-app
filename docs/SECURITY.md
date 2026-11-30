# Security

Security is applied in four layers. Each control below says where it lives, so you can show it.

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

| Control | Tool |
|---|---|
| Leaked secrets in commits | Gitleaks |
| Insecure code patterns | Semgrep |
| Vulnerable dependencies and risky configuration | Trivy (filesystem) and `npm audit` |
| Dockerfile mistakes | Hadolint |
| Vulnerabilities in the finished images | Trivy (images) |
| Running application attacked from outside | OWASP ZAP baseline scan |
| Immutable, traceable versions | Images tagged with the commit ID |

The security scans block merges on high and critical findings. A real example from this project: the first dependency audit found three high-severity problems in production packages, and they were fixed by upgrading rather than ignoring them.

## Kubernetes

| Control | Where |
|---|---|
| Containers run as non-root with a read-only filesystem, no extra privileges, all capabilities dropped | Pod specs in `campusbites-config/apps/campusbites/base` |
| Pods do not receive a Kubernetes API token (`automountServiceAccountToken: false`) | Same |
| Network policies: deny by default; only ingress to frontend, frontend to backend, backend to database | `base/networkpolicy.yaml` |
| The database is not exposed outside the cluster | No ingress, no public service |
| Resource requests and limits on every container | Pod specs |
| Secrets are not in Git | Created at bootstrap by Terraform |

## Infrastructure

| Control | Where |
|---|---|
| Only ports 80 and 22 are open; SSH accepts keys only | `campusbites-infra/main.tf` |
| IMDSv2 required, encrypted disk | `campusbites-infra/main.tf` |
| Terraform runs under a dedicated IAM user, not the root account | Setup guide |
| State file and variables never committed | `.gitignore` |
| Billing alert and teardown procedure | `INFRASTRUCTURE.md` |

## Known limitations (be open about these)

- **No HTTPS.** Traffic and cookies are not encrypted in transit, and the cookie is not marked Secure. A real deployment needs a domain and a certificate manager.
- **Stateless sessions.** Logging out clears the cookie, but a stolen token stays valid until it expires (8 hours). Changing a password does not end other sessions.
- **One database copy.** Backups live on the same disk as the database.
- **SSH is open to the internet by default** (keys only). It should be limited to the team's addresses.
- **Demo credentials** exist in local and dev environments only; prod has none.
- **The Terraform state file contains the generated secrets** and must stay private.
