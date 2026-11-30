# Demo guide

This guide walks through the full demonstration: the application, the pipeline, and five GitOps scenarios. Every step says what to **Do**, what you **should see**, what to **Say** to the instructor, and what to **Capture** as evidence.

> **Honesty note.** The application, tests, manifests and scripts behind this guide were tested on the author's side (unit and integration tests, manifest validation, the backup and restore scripts against a real database). The steps that run on the live AWS cluster have not been rehearsed yet. **Rehearse every scenario and tick its box below.** Write down anything that behaves differently and fix this guide.

## Rehearsal log

| Scenario | Rehearsed OK (date, who) |
|---|---|
| 1. Automated deployment | |
| 2. Self-healing | |
| 3. Git-based rollback | |
| 4. Scaling through Git | |
| 5a. Configuration change | |
| 5b. Infrastructure change (Terraform) | |
| Promotion to prod | |
| Backup and restore drill | |
| Monitoring (after the monitoring pack is added) | |

## Timing (about 14 minutes)

| Part | Minutes | Required? |
|---|---|---|
| 1. The application | 1.5 | Yes |
| 2. CI pipeline and the blocked change | 2 | Yes |
| 3. Scenario 1: automated deployment | 2 | Yes |
| 4. Scenario 2: self-healing | 1.5 | Yes |
| 5. Scenario 3: Git-based rollback | 1.5 | Yes |
| 6. Scenario 4: scaling through Git | 1.5 | If time allows |
| 7. Scenario 5: configuration and infrastructure change | 2 | If time allows |
| 8. Promotion to prod | 1 | Yes |
| 9. Backup and restore | 1 | Optional |
| 10. Monitoring | 1.5 | Yes, once available |

## Before you start (three hours before the presentation)

Replace `SERVER_IP` with your server's address everywhere below.

1. **The server is healthy.** From your laptop:
   ```bash
   ssh -i ~/.ssh/campusbites ubuntu@SERVER_IP "kubectl get pods -A --no-headers | grep -vE 'Running|Completed'"
   ```
   *You should see:* nothing printed. Any line shown is a pod that is not healthy.
2. **Argo CD shows both apps Synced and Healthy:** open `http://argocd.SERVER_IP.sslip.io`.
3. **Smoke test passes on dev:** from the `campusbites-app` folder:
   ```bash
   bash scripts/smoke-test.sh http://dev.SERVER_IP.sslip.io
   ```
   *You should see:* `All checks passed.`
4. **Make Argo CD notice changes within 30 seconds** (only needed on a server created before this setting existed; new servers have it):
   ```bash
   ssh -i ~/.ssh/campusbites ubuntu@SERVER_IP
   kubectl -n argocd patch configmap argocd-cm --type merge -p '{"data":{"timeout.reconciliation":"30s","timeout.reconciliation.jitter":"5s"}}'
   kubectl -n argocd rollout restart statefulset/argocd-application-controller
   ```
   If a change ever seems slow, click **Refresh** on the application in Argo CD to force an immediate check.
5. **Clone the config repo** on your laptop and on the server (the restore drill uses the server copy):
   ```bash
   git clone https://github.com/ShahHunain/campusbites-config.git
   ```
6. **Open these tabs, in order:** the app (dev), the app (prod), Argo CD, GitHub Actions of `campusbites-app`, the `campusbites-config` repo, Grafana (when available). Log in to GitHub and Argo CD beforehand.
7. **Open two terminals:** one connected to the server over SSH, one in your local `campusbites-config` folder.

### The timing trick

The pipeline takes about 10 to 15 minutes, which is too long to wait on stage. **Merge the demo pull request in Part 3 at the very start of your presentation.** By the time you reach the demo, the pipeline has finished and you present it as evidence. The scenarios that change only the config repo (2 to 5) take under a minute, so they are your live moments.

### Reading Argo CD

| Label | Meaning |
|---|---|
| **Synced** / **OutOfSync** | The cluster does / does not match Git |
| **Healthy** / **Progressing** / **Degraded** | Pods are ready / still starting / failing |
| The resource tree | Click an application to see every resource and its state |

---

## Part 1: The application (1.5 min)

**Do**
1. Open `http://dev.SERVER_IP.sslip.io`. Point at the footer: version, environment, pod name.
2. Click **Register**, create a student (letters and spaces in the name), then **Log in** with it.
3. Add two items, add a note, **Place order**. Open **My orders**.
4. Log out. Log in as the admin (`admin@campusbites.local` and the admin password you chose in Terraform). Open **Admin**, then **Orders**, and click **Start preparing**, then **Mark ready**.
5. Briefly show **Menu** and **Daily summary**.

**You should see:** the order moves through statuses; the student's page updates within about 10 seconds.

**Say:** "This is a real application with students, canteen staff, a database and permissions. Everything we show next delivers and runs this application."

**Capture:** screenshot of the menu with the footer, and of the admin orders page.

## Part 2: CI pipeline and a blocked change (2 min)

**Do**
1. In `campusbites-app` on GitHub open the **Actions** tab and a finished **CI** run. Walk across the jobs: backend, frontend, security, build, full-stack test, deploy to dev.
2. Open the prepared pull request that adds a fake secret and show the red **Security scans** check.

**You should see:** a pipeline graph with green ticks, and one blocked pull request with a failing secret scan.

**Say:** "Every change is tested and scanned before it can merge. The pipeline never touches the cluster. Its only output is a commit in the config repository."

**Capture:** screenshot of the green pipeline, the failing check, the uploaded ZAP report.

## Part 3: Scenario 1, automated deployment (2 min)

**Do (start at the beginning of your talk)**
1. In your local `campusbites-app` folder:
   ```bash
   git checkout -b demo/title-change
   ```
   Edit `frontend/src/App.jsx`: change `<strong>CampusBites</strong>` to `<strong>CampusBites Canteen</strong>`.
   ```bash
   git commit -am 'Change the app title'
   git push -u origin demo/title-change
   ```
2. On GitHub open the pull request, wait for the checks to pass, and **Merge**.
3. **At demo time** show: Actions (finished run), then the `campusbites-config` repo (a new commit `ci: deploy <version> to dev`), then Argo CD `campusbites-dev` (last sync time), then refresh the dev site.

**You should see:** the new title on the page, and a footer version equal to the first 7 characters of the commit.

**Say:** "A developer merged code. The pipeline built and scanned the images, pushed them to the registry, and wrote the new version into the config repo. Argo CD noticed and updated the cluster. Nobody ran a deployment command."

**Capture:** the config repo commit, Argo CD Synced and Healthy, the footer version.

## Part 4: Scenario 2, self-healing (1.5 min)

**Do** (in the SSH terminal; keep the dev site and Argo CD visible)
```bash
kubectl -n campusbites-dev scale deployment backend --replicas=0
kubectl -n campusbites-dev get pods -w
```
Refresh the dev site once (it will show an error). Press **Ctrl+C** to stop watching when the backend pod is back.

**You should see:** the backend pod disappears, Argo CD briefly shows the backend as **OutOfSync**, then the pod returns and the status goes back to **Synced** and **Healthy** with no one touching Git.

**Say:** "I changed the cluster by hand, which is configuration drift. Argo CD compared it with Git, saw the difference and reverted it. Git is the source of truth."

**Capture:** the OutOfSync state in Argo CD and the returning pod.

## Part 5: Scenario 3, Git-based rollback (1.5 min)

**Do** (local `campusbites-config` folder)
```bash
git pull
git log --oneline -5
git revert --no-edit <hash of the latest "ci: deploy" commit>
git push
```
Watch Argo CD and refresh the dev site.

**You should see:** a new revert commit, Argo CD syncing, pods rolling over, and the footer version going back to the previous one (the title change disappears).

**Say:** "To roll back, we revert a commit. Argo CD restores the previous version. The history in Git is our audit trail. A rollback restores the application version; our database migrations only add things, so the older version keeps working."

**Capture:** the revert commit and the footer showing the older version.

## Part 6: Scenario 4, scaling through Git (1.5 min)

**Do** (local `campusbites-config` folder)
1. Edit `apps/campusbites/overlays/dev/kustomization.yaml` and change the backend replica count from `1` to `3`.
   ```bash
   git commit -am 'Scale the dev backend to 3 replicas'
   git push
   ```
2. In the SSH terminal:
   ```bash
   kubectl -n campusbites-dev get pods
   ```
3. Refresh the dev site several times and watch the pod name in the footer.

**You should see:** three backend pods, and the footer's pod name changing between refreshes (traffic is shared).

**Say:** "Scaling is a code change that is reviewed and applied automatically. In production, replica count is controlled by an autoscaler instead, so Git defines the limits (2 to 4) and Kubernetes decides within them."

**Capture:** three pods running and two different pod names in the footer. Afterwards set the count back to `1` the same way.

## Part 7: Scenario 5, configuration and infrastructure change (2 min)

### 5a. Configuration change

**Do**
1. In `apps/campusbites/overlays/dev/kustomization.yaml` change `LOG_LEVEL=info` to `LOG_LEVEL=warn`, commit and push.
2. In the SSH terminal, before and after:
   ```bash
   kubectl -n campusbites-dev get pods -w
   kubectl -n campusbites-dev logs deploy/backend --tail=5
   ```
   Keep refreshing the dev site while the pods change.

**You should see:** new pods start and become ready before the old ones stop (the site stays up), and the request log lines stop appearing for normal traffic.

**Say:** "Even a setting is code. Changing it creates a new version of the configuration, and Kubernetes replaces the pods one by one with no downtime."

**Capture:** the rolling update in `get pods -w`.

### 5b. Infrastructure change (Terraform)

**Do** (Shah's laptop, in the `campusbites-infra` folder)
1. In `main.tf`, inside `default_tags`, add a line such as `Course = "Applied DevOps"`.
2. Run:
   ```bash
   terraform plan
   ```

**You should see:** a plan that says some resources will be **updated in place** and none destroyed (tag changes only). Optionally run `terraform apply`; changing tags is safe.

**Say:** "Infrastructure is also code, reviewed in pull requests and checked by CI. We apply it manually on purpose, because it can affect everything. Terraform manages the server outside Kubernetes; Argo CD manages what runs inside it."

**Capture:** the plan output.

## Part 8: Promotion to prod (1 min)

**Do**
1. In `campusbites-config` on GitHub: **Actions**, **Promote dev to prod**, **Run workflow**.
2. Open the new pull request. Show **Files changed**: the prod image tags now equal dev's. Click **Merge pull request**.
3. Show Argo CD `campusbites-prod` syncing. Open `http://app.SERVER_IP.sslip.io`.

**You should see:** two backend and two frontend pods in prod, and the same version in the footer as dev.

**Say:** "Prod never changes automatically. A person reviews and approves a pull request, which is our release approval."

**Capture:** the pull request and prod Synced and Healthy.

## Part 9: Backup and restore (1 min, optional)

**Do** (SSH terminal)
```bash
kubectl -n campusbites-dev create job --from=cronjob/postgres-backup manual-backup-1
kubectl -n campusbites-dev logs -f job/manual-backup-1
kubectl -n campusbites-dev apply -f campusbites-config/apps/campusbites/ops/restore-drill-job.yaml
kubectl -n campusbites-dev logs -f job/postgres-restore-drill
kubectl -n campusbites-dev delete job postgres-restore-drill manual-backup-1
```

**You should see:** a backup file listed, then a table with the counts of users, menu items and orders from the restored copy, then `Restore drill finished. The live database was not touched.`

**Say:** "A backup only counts if you can restore it. This restores into a scratch database so we can prove it without risking live data. Today the backups live on the same disk, so the next step would be copying them to object storage."

**Capture:** the counts table.

## Part 10: Monitoring (1.5 min)

*To be completed when the monitoring pack is added to the config repo. It will show CPU, memory, pod availability, request rate, error rate, latency and database health in Grafana, plus an alert reaching Discord. Fill in the steps here after the first rehearsal.*

## Feature list to present

- Complete application: login and roles, menu management, ordering, order lifecycle, admin summary
- Immutable, traceable releases: every image tagged with its commit
- CI with tests, secret scanning, code analysis, dependency and image scanning, Dockerfile linting, full-stack test and a dynamic security scan
- End-to-end GitOps with Argo CD: automatic sync, self-healing, pruning, drift detection
- Git-based rollback and promotion by reviewed pull request
- Safe database migrations as an ordered, once-per-release job
- Kubernetes hardening: probes, limits, non-root, network policies, zero-downtime rollouts, autoscaling, disruption budgets
- Infrastructure as code on AWS with Terraform, with secrets generated and never stored in Git
- Backups with a tested restore drill
- Documentation with diagrams, a demo guide and a troubleshooting guide
