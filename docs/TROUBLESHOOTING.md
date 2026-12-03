# Troubleshooting

Find the symptom, check the likely cause, apply the fix. If it does not help, copy the **exact error text** and the
**step you were on**; that is what is needed to diagnose it. On the server, `doctor.sh` prints a full report that is safe to share:

```bash
curl -fsSL https://raw.githubusercontent.com/ShahHunain/campusbites-config/main/scripts/doctor.sh | bash
```

## Look in the right place first

| Where the problem is | What to open |
|---|---|
| Code does not build or tests fail | GitHub, **Actions** tab, click the red job, read the last lines; download the artifacts |
| The app does not deploy | Argo CD, click the application, read the red message on the failing resource |
| A pod is unhealthy | `kubectl get pods -n campusbites-dev`, then `kubectl describe pod <name> -n campusbites-dev` and `kubectl logs <name> -n campusbites-dev` |
| The server did not set itself up | `sudo tail -100 /var/log/campusbites-bootstrap.log` on the server |
| Terraform fails | The message under `Error:` |

## This laptop / local tools

| Symptom | Likely cause | Fix |
|---|---|---|
| Docker Desktop: "WSL2 is unable to start since virtualization is not enabled" | Virtualization is off in the BIOS | Enable Intel VT-x / AMD-V (SVM) in the BIOS, then `wsl --install`. Until then use the GitHub workflows, which run Docker, kind and Terraform for you |
| `bash` in PowerShell says WSL is not installed | `bash` resolves to the WSL launcher | Use Git Bash: `& "C:\Program Files\Git\bin\bash.exe" scripts/smoke-test.sh <url>` |
| `git push` is refused: "refusing to allow a Personal Access Token to create or update workflow ... without `workflow` scope" | The token used for the push has no **Workflows** permission | Push with your own GitHub login (Git Credential Manager opens a browser), or give the token **Workflows: Read and write**. Do not add it to the CI token |
| Local backend tests cannot connect | No PostgreSQL, or `TEST_DATABASE_URL` points elsewhere | Start PostgreSQL; the test database name must contain `test` |

## Local development (Docker Compose)

| Symptom | Likely cause | Fix |
|---|---|---|
| `docker compose up` cannot connect to Docker | Docker Desktop is not running | Start Docker Desktop and wait until it says running |
| Port already in use (8080, 4000 or 5432) | Another program uses it | Close it, or stop old containers with `docker compose down` |
| The site opens but the menu is empty | The one-off setup job has not finished or failed | `docker compose logs migrate` and look for `Seed complete` |
| Cannot log in with the demo accounts | Database was reset, or the seed did not run | `docker compose down -v` then `docker compose up --build` |
| Out of memory on an 8 GB laptop | Docker Desktop is using too much | Limit it with a `.wslconfig` file (`memory=4GB`) |

## CI pipeline

| Symptom | Likely cause | Fix |
|---|---|---|
| Backend job fails on tests | Test database not ready, or a real failing test | Read the failing test name; run `npm test` locally against a test database |
| Security job: Gitleaks fails | A real secret in the commit, or a demo credential not in the allowlist | Remove the secret **and rotate it** (it stays in history); for a harmless demo value add the file to `.gitleaks.toml` |
| Security job: Semgrep or Trivy fails | A genuine finding | Fix it. Suppress only with a written reason (`.trivyignore` has examples) |
| Build job: "The image runs as root" | A Dockerfile lost its `USER` line | Add `USER node` (backend) or `USER 101` (frontend) back |
| Build job: Trivy fails on an image | A vulnerable package in a base image | Rebuild to pick up the newer base image, or update the dependency |
| Integration job fails at "PostgreSQL is reachable" | Migrations or seed failed | Download `integration-reports`, read `compose-logs.txt` (look at the `migrate` lines) |
| Integration job fails at the smoke test | A real regression | `smoke-test.txt` in the artifact says which step; run the stack locally |
| ZAP step shows warnings | Findings of the baseline scan | Not blocking; read `zap-report.html` in the artifact |
| Deploy to dev fails while checking out or pushing to the config repo | `CONFIG_REPO_TOKEN` missing, expired (30 Dec 2026) or without permission, or `main` protected against it | Recreate it: fine-grained, only `campusbites-config`, **Contents: Read and write**; allow it to bypass the protection of `main` |
| Promote workflow: "nothing to promote" | Prod already runs the dev version | Deploy something new to dev first |
| Promote workflow fails creating the pull request | GitHub Actions may not create pull requests in the config repo | Config repo, Settings, Actions, General: enable **Allow GitHub Actions to create and approve pull requests** |
| Pushing images fails with 403 | Package settings or repository permissions | The workflow needs `packages: write`; the package must be linked to the repo |

## Config repo checks

| Symptom | Likely cause | Fix |
|---|---|---|
| `validate.yml`: kubeconform error | A field name or type is wrong | The message names the object and the field |
| `validate.yml`: "Run scripts/configure.sh first" | A `__SERVER_IP__` placeholder is left | `./scripts/configure.sh <ip>` |
| `gitops-e2e.yml` times out waiting for applications | An application never became Healthy | Read the "Timed out" block and the Diagnostics step: it prints the failing resources, events and pod logs |
| `gitops-e2e.yml`: smoke test fails on dev | The app does not work with this change | Same as a failing deployment on AWS: fix before merging |
| `gitops-e2e.yml`: self-healing test fails | Self-heal is off, or the application is not auto-synced | Check `syncPolicy.automated.selfHeal: true` |

## Kubernetes and Argo CD

| Symptom | Likely cause | Fix |
|---|---|---|
| Pods show `ImagePullBackOff` | The package is private, or the tag does not exist yet | Make the GHCR packages **Public**; check the tag in the overlay matches a pushed image |
| Pods show `CrashLoopBackOff` | The app fails on start | `kubectl logs <pod> -n campusbites-dev --previous` and read the last lines |
| Event: `violates PodSecurity "restricted:latest"` | A new pod spec misses a security setting | Add `runAsNonRoot`, `allowPrivilegeEscalation: false`, `capabilities.drop: [ALL]`, `seccompProfile: RuntimeDefault` |
| Event: `exceeded quota: environment-budget` | The environment's budget is used up (often during a rollout with many replicas) | Lower replicas or requests, or raise the quota in `base/policies.yaml` (prod: `overlays/prod/resources-prod.yaml`) |
| The database pod fails after the upgrade with a permission error | Data files not owned by uid 70 | `kubectl -n <ns> exec postgres-0 -- ls -ln /var/lib/postgresql/data/pgdata` should show owner 70. Data created by the official image is already owned by 70; if not, fix ownership once on the server under `/var/lib/rancher/k3s/storage/pvc-*_<ns>_data-postgres-0` with `sudo chown -R 70:70` |
| The sync stops at the migration job | The migration failed or cannot reach the database | `kubectl logs job/campusbites-migrate -n campusbites-dev`; then `unstick.sh` (see `doctor.sh`) |
| Argo CD: "application destination ... is not permitted in project" | An application points outside its AppProject | Check `argocd/apps/projects.yaml` destinations and source repos |
| Argo CD: "resource ... is not permitted in project" | The app tries to create RBAC, service accounts or cluster objects | Not allowed for the app project on purpose; such objects belong in `platform` |
| `monitoring` stays OutOfSync or Progressing for a long time the first time | The Prometheus CRDs and images are large | Wait 5 to 10 minutes, then **Refresh**; check `kubectl -n monitoring get pods` |
| Grafana login fails | Wrong password | `kubectl -n monitoring get secret grafana-admin -o jsonpath='{.data.admin-password}' \| base64 -d` |
| Grafana dashboards are empty | Prometheus is not scraping yet, or the wrong namespace is selected | Wait a minute; pick `campusbites-dev` or `campusbites-prod` at the top |
| The site shows 502 Bad Gateway | The backend is starting, down, or blocked by a network policy | `kubectl get pods -n campusbites-dev`; check `base/networkpolicy.yaml` |
| The site does not open at all | Wrong address, firewall, or ingress not ready | Check the IP, that port 80 is allowed, and `kubectl get ingress -A` |
| An application stays **OutOfSync** | A change is waiting for the next check, or a resource keeps being changed | Click **Refresh**, then read the message on the red resource |
| Nothing happens after a Git push | Argo CD has not checked Git yet | Wait up to 30 seconds or click **Refresh** |
| Prod replica count ignores what is in Git | The autoscaler controls it (by design) | Change the limits in `overlays/prod/hpa.yaml` |
| The autoscaler shows `<unknown>` targets | metrics-server not ready, or pods have no CPU request | `kubectl top pods -n campusbites-prod`; wait a minute after startup |
| The server is slow or pods are killed | Out of memory on the 8 GB server | `kubectl top nodes`; `kubectl top pods -A --sort-by=memory` |
| `kubectl` says it cannot connect | Wrong environment | On the server run `export KUBECONFIG=/etc/rancher/k3s/k3s.yaml` |

## Application

| Symptom | Likely cause | Fix |
|---|---|---|
| Error 429 on login | Rate limit (30 attempts per 15 minutes per address) | Wait, or restart the backend pod |
| Logged out unexpectedly | The 8-hour session expired | Log in again; this is expected |
| Registration says the name is invalid | Names accept letters and spaces only | Remove digits and symbols |
| After registering you are not logged in | By design: registering only creates the account | Log in with the new account |

## Terraform and AWS

| Symptom | Likely cause | Fix |
|---|---|---|
| `UnauthorizedOperation ... explicit deny in a service control policy` on a Describe command | The AWS organization your account belongs to blocks that command | Not your mistake. Set `subnet_id` and `ami_id` in `terraform.tfvars` (see the infra README) |
| Error about the instance type or Free plan | The size is not offered or not allowed in the region or plan | Set `availability_zone` if the zone does not offer it; otherwise choose an allowed size |
| `terraform apply` fails with authentication errors | Wrong AWS keys | Run `aws configure` again; check with `aws sts get-caller-identity` |
| `terraform plan` wants to replace the server | Something that forces replacement changed (instance type, subnet, key) | Stop. Do not apply unless you mean to rebuild; read which attribute says `forces replacement` |
| The server exists but nothing is installed | The bootstrap failed | `sudo tail -100 /var/log/campusbites-bootstrap.log`; fix and re-run `sudo bash /var/lib/cloud/instance/scripts/part-001` |
| local-kind: `Cannot connect to the Docker daemon` | Docker Desktop is not running | Start it (needs virtualization in the BIOS) |
| local-kind: `port 80 is already allocated` | Another program or cluster uses port 80 | Stop it, or `kind delete cluster` the other cluster |
| `terraform.yml`: the local apply waits forever for Argo CD | The config repo `main` does not have `argocd/local` yet | Merge the config repo pull request first, then re-run the workflow |
| Lost the state file | The laptop was wiped | Delete the resources in the AWS console by hand |

## Quick command list (on the server)

```bash
kubectl get pods -A                                # everything running
kubectl -n argocd get applications                 # Argo CD applications and their status
kubectl describe pod <name> -n campusbites-dev     # why a pod is unhappy
kubectl logs <name> -n campusbites-dev             # what the app printed
kubectl top pods -A                                # CPU and memory use
kubectl -n campusbites-prod get hpa                # autoscalers
kubectl get events -n campusbites-dev --sort-by=.lastTimestamp   # what just happened
```
