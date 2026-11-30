# Troubleshooting

Find the symptom, check the likely cause, apply the fix. If it does not help, copy the **exact error text** and the **step you were on**; that is what is needed to diagnose it.

## Look in the right place first

| Where the problem is | What to open |
|---|---|
| Code does not build or tests fail | GitHub, **Actions** tab, click the red job, read the last lines |
| The app does not deploy | Argo CD, click the application, read the red message on the failing resource |
| A pod is unhealthy | `kubectl get pods -n campusbites-dev`, then `kubectl describe pod <name> -n campusbites-dev` and `kubectl logs <name> -n campusbites-dev` |
| The server did not set itself up | `sudo tail -100 /var/log/campusbites-bootstrap.log` on the server |
| Terraform fails | The message under `Error:` |

## Local development (Docker Compose)

| Symptom | Likely cause | Fix |
|---|---|---|
| `docker compose up` cannot connect to Docker | Docker Desktop is not running | Start Docker Desktop and wait until it says running |
| Port already in use (8080, 4000 or 5432) | Another program uses it | Close it, or stop old containers with `docker compose down` |
| The site opens but the menu is empty | The one-off setup job has not finished or failed | `docker compose logs migrate` and look for `Seed complete` |
| Cannot log in with the demo accounts | Database was reset, or the seed did not run | `docker compose down -v` then `docker compose up --build` |
| Out of memory on an 8 GB laptop | Docker Desktop is using too much | Limit it with a `.wslconfig` file (see the setup guide) |

## CI pipeline

| Symptom | Likely cause | Fix |
|---|---|---|
| Backend job fails on tests | Test database not ready, or a real failing test | Read the failing test name; run `npm test` locally against a test database |
| Security job: Gitleaks fails | A real secret in the commit, or a demo credential not in the allowlist | Remove the secret and rotate it; for a harmless demo value add the file to `.gitleaks.toml` |
| Security job: Semgrep or Trivy fails | A genuine finding | Fix it. Suppress only with a written reason |
| Build job: Trivy fails on an image | A vulnerable package in a base image | Rebuild to pick up the newer base image, or update the dependency |
| Full-stack test job fails | Smoke test failure, or ZAP found a failing rule | Open the job log and the ZAP report artifact. This job does not block deployment |
| Deploy to dev fails while checking out the config repo | `CONFIG_REPO_TOKEN` missing or wrong, or the token lacks permission | Recreate the token with **Contents: Read and write** on `campusbites-config` and update the secret |
| Pushing images fails with 403 | Package settings or repository permissions | Check that the workflow has `packages: write` and the package is linked to the repo |

## Kubernetes and Argo CD

| Symptom | Likely cause | Fix |
|---|---|---|
| Pods show `ImagePullBackOff` | The package is private, or the tag does not exist yet | Make the GHCR packages **Public**; check the tag in the overlay matches a pushed image |
| Pods show `CrashLoopBackOff` | The app fails on start | `kubectl logs <pod> -n campusbites-dev --previous` and read the last lines |
| The sync stops at the migration job | The migration failed or cannot reach the database | `kubectl logs job/campusbites-migrate -n campusbites-dev`; check the database pod is Running |
| Sync fails with an invalid host name containing `__SERVER_IP__` | `configure.sh` was not run, or not pushed | Run `bash scripts/configure.sh SERVER_IP` in the config repo, commit and push |
| The site shows 502 Bad Gateway | The backend is starting, down, or blocked by a network policy | `kubectl get pods -n campusbites-dev`; if the pods are fine, test by temporarily removing `networkpolicy.yaml` from the base kustomization |
| The site does not open at all | Wrong address, firewall, or ingress not ready | Check the IP, that port 80 is allowed, and `kubectl get ingress -A` |
| An application stays **OutOfSync** | A change is waiting for the next check, or a resource keeps being changed | Click **Refresh**, then read the message on the red resource |
| Nothing happens after a Git push | Argo CD has not checked Git yet | Wait up to 30 seconds or click **Refresh** |
| Prod replica count ignores what is in Git | The autoscaler controls it (by design) | Change the autoscaler limits in `overlays/prod/hpa.yaml` instead |
| The server is slow or pods are killed | Out of memory on the 8 GB server | `kubectl top nodes`; scale dev down to 1 replica |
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
| `UnauthorizedOperation ... explicit deny in a service control policy` on a Describe command | The AWS organization your account belongs to blocks that command | It is not your mistake. Skip the command; set `subnet_id` and `ami_id` in `terraform.tfvars` if Terraform needs them (see the infra README) |
| Error about the instance type or Free plan | The size is not offered or not allowed in the region or plan | Set `availability_zone` if the zone does not offer it; otherwise send the exact message |
| `terraform apply` fails with authentication errors | Wrong AWS keys | Run `aws configure` again; check with `aws sts get-caller-identity` |
| The server exists but nothing is installed | The bootstrap failed | `sudo tail -100 /var/log/campusbites-bootstrap.log`; fix and re-run `sudo bash /var/lib/cloud/instance/scripts/part-001` |
| Lost the state file | The laptop was wiped | Delete the resources in the AWS console by hand |

## Quick command list (on the server)

```bash
kubectl get pods -A                                # everything running
kubectl get applications -n argocd                 # Argo CD applications and their status
kubectl describe pod <name> -n campusbites-dev     # why a pod is unhappy
kubectl logs <name> -n campusbites-dev             # what the app printed
kubectl top pods -A                                # CPU and memory use
kubectl get events -n campusbites-dev --sort-by=.lastTimestamp   # what just happened
```
