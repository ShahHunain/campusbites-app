# Demo guide

This guide walks through the full demonstration: the application, the pipeline, the five GitOps scenarios, promotion,
autoscaling and monitoring. Every part says what to **Do**, what you **should see**, what to **Say**, and what to
**Capture** as evidence. Server: **13.239.160.62**.

| Address | What | Login |
|---|---|---|
| http://dev.13.239.160.62.sslip.io | dev | `student@campusbites.local` / `Student@12345`, admin: `admin@campusbites.local` / the Terraform admin password |
| http://app.13.239.160.62.sslip.io | prod | no demo accounts |
| http://argocd.13.239.160.62.sslip.io | Argo CD | `admin` / see "Before you start" |
| http://grafana.13.239.160.62.sslip.io | Grafana | `admin` / see "Before you start" |

> **Honesty note.** What has been checked so far, and how:
> - Application: 39 backend tests, 10 frontend tests, production build, and the smoke test against the app running locally (all passed on 3 December 2026).
> - Manifests: every Kustomize target builds; the Argo CD root-application patches were simulated locally.
> - The new workflows (`gitops-e2e.yml` in the config repo, `terraform.yml` in the infra repo) deploy everything with Argo CD on a throwaway cluster and test self-healing, the smoke test and monitoring. They run on the pull requests: **check that they are green before relying on a scenario.**
> - Nothing in this guide has been rehearsed on the AWS server since the monitoring and hardening changes. **Rehearse every part and fill in the log below.** Write down anything that behaves differently and fix this guide.

## Rehearsal log

| Part | Automated check that covers it | Rehearsed on AWS (date, who, OK?) |
|---|---|---|
| 1. The application | smoke test in CI and in `gitops-e2e.yml` | |
| 2. CI and a blocked change | the CI run itself | |
| 3. Automated deployment | `deploy-dev` job (CI on `main`) | |
| 4. Self-healing | `scripts/e2e/self-heal-test.sh` in `gitops-e2e.yml` | |
| 5. Git-based rollback | none | |
| 6. Scaling through Git and autoscaling | none (HPA objects validated) | |
| 7a. Configuration change | none | |
| 7b. Infrastructure change (Terraform) | `terraform.yml` (fmt, validate, apply on kind) | |
| 8. Promotion to prod | none | |
| 9. Monitoring | `scripts/e2e/monitoring-test.sh` in `gitops-e2e.yml` | |
| 10. Backup and restore | none (restore script tested against PostgreSQL) | |

## Who presents what (roles A to F of the group guide, about 20 minutes)

| Part | Minutes | Presenter | Laptop needs |
|---|---|---|---|
| Intro and architecture (`ARCHITECTURE.md` diagram) | 2 | Role F | browser |
| 1. The application | 1.5 | Role A | browser |
| 2. CI pipeline and the blocked change | 2.5 | Role C | browser |
| 3. Scenario 1: automated deployment | 2 | Role D | browser |
| 4. Scenario 2: self-healing | 1.5 | Role D | browser (Argo CD) |
| 5. Scenario 3: Git-based rollback | 1.5 | Role D | browser (GitHub) |
| 6a. Scenario 4: scaling through Git | 1 | Role D | browser |
| 6b. Autoscaling under load (k6) | 1.5 | Role B | browser |
| 7a. Scenario 5: configuration change | 1 | Role D | browser |
| 7b. Scenario 5: infrastructure change (Terraform) | 1.5 | Role E (Shah) | Shah's laptop |
| 8. Promotion to prod | 1.5 | Role D | browser |
| 9. Monitoring | 2 | Role F | browser |
| 10. Backup and restore | 1 | Role A | Shah's laptop (SSH), optional |
| Questions | rest | everyone | |

Every part except 7b and 10 can be done from a browser. Only Shah's laptop has the SSH key (`$HOME\.ssh\campusbites`)
and the Terraform state, so the SSH commands and `terraform plan` run there.

---

## One time, after the three pull requests are merged

Merge in this order: **campusbites-config** first (monitoring, hardening, Argo CD projects), then **campusbites-app**
(CI changes; its merge also deploys a new dev version), then **campusbites-infra**.

On Shah's laptop:

```powershell
ssh -i $HOME\.ssh\campusbites ubuntu@13.239.160.62
```

Then on the server:

```bash
# 1. Pod Security labels (new servers get them from the bootstrap; this one was created before)
for env in dev prod; do
  kubectl label namespace campusbites-$env --overwrite pod-security.kubernetes.io/enforce=restricted \
    pod-security.kubernetes.io/warn=restricted pod-security.kubernetes.io/audit=restricted
done

# 2. Everything Synced and Healthy? (monitoring takes about 5 minutes the first time)
kubectl -n argocd get applications

# 3. Full report: pods, monitoring, pod security, web checks
curl -fsSL https://raw.githubusercontent.com/ShahHunain/campusbites-config/main/scripts/doctor.sh | bash
```

*You should see:* `campusbites-dev`, `campusbites-prod`, `monitoring` and `root` all `Synced` and `Healthy`, and
"Nothing looks wrong" at the end of the report. The database pods restart once (they now run as a non-root user):
dev and prod are unavailable for about half a minute while that happens.

## Before you start (on the day, at least two hours before)

1. **Passwords** (Shah, on the server). Write them on paper for the presenters, never into chat or Git:
   ```bash
   kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' | base64 -d; echo
   kubectl -n monitoring get secret grafana-admin -o jsonpath='{.data.admin-password}' | base64 -d; echo
   ```
2. **Health report** (Shah, on the server): the `doctor.sh` command above. *You should see:* "Nothing looks wrong".
3. **Smoke test** (any laptop with Git for Windows, in the `campusbites-app` folder, PowerShell):
   ```powershell
   $env:ADMIN_PASSWORD = 'the-terraform-admin-password'
   & "C:\Program Files\Git\bin\bash.exe" scripts/smoke-test.sh http://dev.13.239.160.62.sslip.io
   $env:SMOKE_READONLY = '1'; & "C:\Program Files\Git\bin\bash.exe" scripts/smoke-test.sh http://app.13.239.160.62.sslip.io; Remove-Item Env:SMOKE_READONLY
   ```
   *You should see:* `All checks passed.` twice.
4. **Prepare the blocked pull request** (Part 2), at least 15 minutes before, on a laptop that can push to `campusbites-app`:
   ```powershell
   .\scripts\demo\insecure-pr.ps1 -Kind secret
   ```
   Open the link it prints and click **Create pull request**. Do not merge it.
5. **Start Part 3 at the very beginning of the presentation** (see the timing trick).
6. **Open these tabs, in order:** dev, prod, Argo CD (logged in), GitHub Actions of `campusbites-app`, the `campusbites-config`
   repo, Grafana (logged in, dashboard "CampusBites - Application").

### The timing trick

The app pipeline takes about 10 to 15 minutes, too long to wait on stage. **Merge the demo pull request of Part 3 at the
very start of the presentation.** By the time you reach Part 3, it has finished and you present it as evidence. The
scenarios that change only the config repo (4 to 8) take about a minute, so they are your live moments.

### Reading Argo CD

| Label | Meaning |
|---|---|
| **Synced** / **OutOfSync** | The cluster does / does not match Git |
| **Healthy** / **Progressing** / **Degraded** / **Missing** | Ready / still starting / failing / should exist but does not |
| The resource tree | Click an application to see every resource, its sync wave and state |
| **Refresh** | Look at Git now instead of waiting up to 30 seconds |

---

## Part 1: The application (1.5 min)

**Do**
1. Open `http://dev.13.239.160.62.sslip.io`. Point at the footer: version (the commit), environment, pod name.
2. Click **Register**, create a student (letters and spaces in the name), then **Log in** with it.
3. Add two items, add a note, **Place order**. Open **My orders**.
4. Log out. Log in as the admin. Open **Admin**, **Orders**, click **Start preparing**, then **Mark ready**.
5. Briefly show **Menu** and **Daily summary**.

**You should see:** the order moves through statuses; the student's page updates within about 10 seconds.

**Say:** "This is a real application with students, canteen staff, a database and permissions. Everything we show next builds, delivers, protects and watches this application."

**Capture:** the menu with the footer, the admin orders page.

## Part 2: CI pipeline and a blocked change (2.5 min)

**Do**
1. `campusbites-app` on GitHub, **Actions**, the latest **CI** run on `main`. Walk across the graph: backend, frontend,
   security, build (two images), integration, deploy to dev.
2. Scroll to **Artifacts**: coverage report, Trivy image reports, ZAP report, smoke test output. Open the run **Summary**
   (coverage table, ZAP table, pushed image names).
3. Open the prepared pull request (**Add payment client**). Show the red **Security scans** check, click it: Gitleaks
   names the file and line. Point out that **Build** and **Deploy** never ran.

**You should see:** a green pipeline, and a blocked pull request with a failing secret scan.

**Say:** "Every change is linted, tested against a real database, scanned for secrets, insecure code, vulnerable
dependencies and image vulnerabilities, then the whole stack is started and attacked by OWASP ZAP. The pipeline never
touches the cluster: its only output is a commit in the config repository. A leaked key stops here, before any image exists."

**Capture:** the green run graph, the artifacts list, the failing check.

*Variant:* `.\scripts\demo\insecure-pr.ps1 -Kind dependency` adds lodash 4.17.20 (a known high-severity vulnerability):
`npm audit` and Trivy fail instead. After the demo, close the pull requests and delete the branches (the script prints how).

## Part 3: Scenario 1, automated deployment (2 min)

**Do (at the beginning of your talk)**
1. On GitHub open `campusbites-app`, file `frontend/src/App.jsx`, click the pencil. Change `<strong>CampusBites</strong>`
   to `<strong>CampusBites Canteen</strong>`. **Commit changes**, choose **Create a new branch and start a pull request**,
   then **Create pull request**. When the checks are green, **Merge**.
   (PowerShell alternative: `git checkout -b demo/title-change`, edit, `git commit -am "Change the app title"`, `git push -u origin demo/title-change`.)
2. **At demo time** show: Actions (the finished run on `main`), the `campusbites-config` commits (a new
   `ci: deploy <version> to dev`), Argo CD `campusbites-dev` (**Last Sync** with that revision), then refresh the dev site.

**You should see:** the new title, and a footer version equal to the first 7 characters of the merge commit.

**Say:** "A developer merged code. The pipeline built and scanned the images, pushed them to the registry, and wrote the
new version into the config repo. Argo CD noticed and updated the cluster in order: database, migration, then the app.
Nobody ran a deployment command, and CI has no access to the cluster."

**Capture:** the config repo commit, Argo CD Synced and Healthy, the footer version.

## Part 4: Scenario 2, self-healing (1.5 min)

**Do** (Argo CD, application `campusbites-dev`, keep the dev site open in another tab)
1. In the resource tree click the **backend** Deployment (`deploy`), menu **⋮**, **Delete**, confirm with the name.
2. Watch the tree. Refresh the dev site once.

*SSH alternative (Shah's laptop):* `kubectl -n campusbites-dev scale deployment backend --replicas=0`, then
`kubectl -n campusbites-dev get pods -w` (Ctrl+C to stop).

**You should see:** the backend shows **Missing** and the app **OutOfSync** for a few seconds, then Argo CD recreates it
(new pod, Progressing, then Healthy) and the app is back to **Synced** with nobody touching Git. The site may show an
error for a few seconds.

**Say:** "I changed the cluster by hand, which is configuration drift. Argo CD compared it with Git, saw the difference
and put it back. Git is the source of truth, not the cluster. The same check runs automatically on every pull request of
the config repo."

**Capture:** the OutOfSync/Missing state, then Synced and Healthy. In Grafana (GitOps dashboard) the sync shows up too.

## Part 5: Scenario 3, Git-based rollback (1.5 min)

**Do** (GitHub, `campusbites-config`, **Commits**)
1. Open the latest `ci: deploy <version> to dev` commit (from Part 3). Show the diff: the image tag line.
2. Revert it. In PowerShell, in a clone of `campusbites-config`:
   ```powershell
   git pull
   git log --oneline -5
   git revert --no-edit <hash of that commit>
   git push
   ```
   (With branch protection on `main`: `git push origin HEAD:revert-demo`, open the pull request and merge it.)
3. Watch Argo CD `campusbites-dev`, then refresh the dev site.

**You should see:** a new revert commit, Argo CD syncing, pods rolling over, the footer version going back to the previous
one and the title change gone.

**Say:** "To roll back, we revert a commit. Argo CD restores the previous version, and the history in Git is our audit
trail. Our database migrations only add things, so the older version keeps working with the newer schema."

**Capture:** the revert commit and the footer showing the older version.

## Part 6: Scenario 4, scaling through Git and autoscaling (2.5 min)

### 6a. Scaling through Git (dev)

**Do**
1. GitHub, `campusbites-config`, `apps/campusbites/overlays/dev/kustomization.yaml`, pencil. Under `replicas:` change the
   backend `count: 1` to `count: 3`. Commit (new branch and pull request, then merge; or directly to `main` if allowed).
2. Argo CD `campusbites-dev`: **Refresh**. Then refresh the dev site several times and watch the pod name in the footer.

**You should see:** three backend pods in the tree, and the footer's pod name changing between refreshes.

**Say:** "Scaling is a reviewed code change, applied automatically. Someone scaling by hand would be undone, as you saw."

### 6b. Autoscaling under load (prod)

**Do**
1. `campusbites-app`, **Actions**, **Load test**, **Run workflow**: url `http://app.13.239.160.62.sslip.io`, users `40`, hold `4m`.
2. Argo CD `campusbites-prod`: watch the backend Deployment. Grafana, "CampusBites - Application", namespace `campusbites-prod`:
   requests per second, latency, CPU by pod, and the "Autoscaler (prod)" panel.
3. SSH alternative: `kubectl -n campusbites-prod get hpa -w`

**You should see:** within one to three minutes CPU goes above the 60% target and the autoscaler adds backend pods (up to
4). About five minutes after the test ends it scales back to 2. The run summary shows requests per second, error rate and p95 latency.

**Say:** "In production Git does not fix the number of pods: Git defines the limits, 2 to 4 at 60% CPU, and Kubernetes
decides within them. Argo CD is told to ignore the replica count of prod so it does not fight the autoscaler."

**Capture:** the extra pods, the Grafana panels during the load, the k6 summary. Afterwards set dev back to `count: 1`.

## Part 7: Scenario 5, configuration and infrastructure change (2.5 min)

### 7a. Configuration change

**Do**
1. In `apps/campusbites/overlays/dev/kustomization.yaml` change `LOG_LEVEL=info` to `LOG_LEVEL=warn` and commit.
2. Argo CD `campusbites-dev`: **Refresh**. Watch the new ConfigMap (new name suffix) and the pods being replaced. Keep
   refreshing the dev site.

**You should see:** new pods become ready before the old ones stop (the site stays up). The backend pod's **Logs** tab in
Argo CD no longer shows a line per request.

**Say:** "Even a setting is code. Changing it creates a new version of the configuration, and Kubernetes replaces the pods
one by one with no downtime."

### 7b. Infrastructure change (Terraform)

**Do** (Shah's laptop, `campusbites-infra` folder, PowerShell)
1. In `main.tf`, inside `default_tags`, add `Course = "Applied DevOps"` (align the `=` like the lines above).
2. ```powershell
   terraform fmt
   terraform validate
   terraform plan
   ```
3. Show `campusbites-infra`, **Actions**, **Terraform**: the latest run, where CI ran `terraform apply` of the local kind
   module, waited for Argo CD to deploy everything, tested it and destroyed it again.

**You should see:** a plan with resources **updated in-place** (tags only) and `0 to destroy`. Apply is optional (tags are safe).

**Say:** "Infrastructure is code too, reviewed in pull requests and checked by CI, which even creates a complete throwaway
copy of our platform with Terraform on every change. We apply the AWS part manually on purpose, because it affects
everything. Terraform builds the server and installs Argo CD; from then on Argo CD manages what runs inside."

**Capture:** the plan output and the green Terraform workflow.

## Part 8: Promotion to prod (1.5 min)

**Do**
1. `campusbites-config`, **Actions**, **Promote dev to prod**, **Run workflow** (leave the tag empty: it takes what dev runs).
2. Open the pull request it creates (**Pull requests** tab). Show **Files changed** (prod tags = dev tags), the link to
   the code changes, and the checks it started (manifest validation, and the end-to-end test on a throwaway cluster, which
   takes about 15 minutes: run the promotion before the presentation if you want it green on stage).
3. Approve it (**Files changed**, **Review changes**, **Approve**), then **Merge pull request**. Argo CD `campusbites-prod` syncs. Open `http://app.13.239.160.62.sslip.io`.

**You should see:** prod's footer shows the same version as dev; at least two backend and two frontend pods.

**Say:** "Prod never changes automatically. A person reviews and approves a pull request, which is our release approval
and audit record. Before anyone approves, the change has already been deployed and tested on a throwaway cluster."

**Capture:** the pull request with its checks, prod Synced and Healthy.

*If prod already runs the dev version, the workflow stops with "nothing to promote": do Part 3 first.*

## Part 9: Monitoring (2 min)

**Do** (Grafana, folder **CampusBites**)
1. Dashboard **CampusBites - Application**, namespace `campusbites-prod`: the top row "Is the application healthy?"
   (backend and frontend pods ready, database, requests per second, server errors, p95 latency), then traffic by route
   and status code, business activity (orders placed), CPU and memory by pod, the autoscaler, and the database panels.
2. Dashboard **CampusBites - GitOps and Cluster**: "Argo CD: is the cluster equal to Git?" (synced, out of sync, healthy),
   syncs per application (the syncs from Parts 3 to 8 are visible), node CPU and memory, pods not running.
3. **Alerting**, **Alert rules**: the CampusBites rules (backend down, database down, restarts, error rate, latency,
   Argo CD out of sync or unhealthy).

**You should see:** live data, the load test of Part 6 as a peak in requests and CPU, and the extra backend pods.

**Say:** "Monitoring is deployed by Argo CD like everything else: Prometheus, Grafana, the dashboards, the scrape targets
and the alert rules are all in Git. The application exports its own request metrics, the database has an exporter, and
Argo CD reports sync and health. In a real deployment the alerts would also be sent to a chat channel."

**Capture:** both dashboards and the alert rules list.

## Part 10: Backup and restore (1 min, optional, Shah's laptop over SSH)

```bash
kubectl -n campusbites-dev create job --from=cronjob/postgres-backup manual-backup-1
kubectl -n campusbites-dev logs -f job/manual-backup-1
git clone https://github.com/ShahHunain/campusbites-config.git 2>/dev/null; git -C campusbites-config pull
kubectl -n campusbites-dev apply -f campusbites-config/apps/campusbites/ops/restore-drill-job.yaml
kubectl -n campusbites-dev logs -f job/postgres-restore-drill
kubectl -n campusbites-dev delete job postgres-restore-drill manual-backup-1
```

**You should see:** a backup file listed, then the counts of users, menu items and orders from the restored copy, then
`Restore drill finished. The live database was not touched.`

**Say:** "A backup only counts if you can restore it. This restores into a scratch database, so we prove it without
risking live data. The backups are on the same disk today; the next step would be copying them to object storage."

---

## Likely questions

| Question | Short answer |
|---|---|
| Why Argo CD and not CI deploying with kubectl? | Pull-based: the cluster pulls its state, CI holds no cluster credentials, drift is detected and reverted, Git is the audit log |
| How are secrets handled? | Generated by Terraform (app) or inside the cluster (Grafana), never in Git; CI uses a fine-grained token limited to the config repo |
| What if a bad version reaches prod? | Revert the promotion commit; Argo CD rolls back. Migrations are additive, so the older app keeps working |
| What stops a vulnerable image? | Trivy fails the build on high or critical findings, before anything is pushed |
| Why one server? | Cost. The trade-off is no high availability; prod still runs 2+ replicas with disruption budgets |
| How do you know a config change works before merging? | `gitops-e2e.yml` deploys the pull request with a real Argo CD on a throwaway cluster and tests it |
| What does the project prevent at the cluster level? | Pod Security "restricted", network policies, quotas, AppProjects limiting what each application may deploy |

## Feature list to present

- Complete application: registration, login and roles, menu management, ordering, order lifecycle, admin summary
- Immutable, traceable releases: every image tagged with its commit, shown in the page footer
- CI: lint, tests against a real database with coverage, secret scanning, code analysis, dependency and image scanning, Dockerfile linting, full-stack integration test with a database check, smoke test, OWASP ZAP; reports kept as artifacts
- Blocked insecure changes demonstrated with real pull requests
- End-to-end GitOps with Argo CD: app of apps, AppProjects, automatic sync, self-healing, pruning, drift detection, sync waves
- Git-based rollback and promotion to prod by reviewed pull request (CODEOWNERS)
- Every config change deployed and tested on a throwaway cluster before merge
- Safe database migrations as an ordered hook before the new version starts
- Kubernetes hardening: Pod Security "restricted", non-root everywhere (database included), read-only filesystems, network policies, probes, limits and quotas, zero-downtime rollouts, autoscaling, disruption budgets
- Monitoring as code: Prometheus, Grafana with two dashboards, database exporter, Argo CD metrics, alert rules
- Load testing with k6 to demonstrate autoscaling
- Infrastructure as code with Terraform: AWS server and a free local kind cluster, both bootstrapping Argo CD; `terraform apply` tested in CI
- Backups with a tested restore drill
- Documentation with diagrams, a demo guide, troubleshooting and a health-report script
