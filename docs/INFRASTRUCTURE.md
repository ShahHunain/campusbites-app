# Infrastructure

Two tools, two jobs. Do not mix them up when you explain the project.

| | Terraform (`campusbites-infra`) | Argo CD (`campusbites-config`) |
|---|---|---|
| Manages | The server (or local cluster) and what it needs to exist, up to Argo CD itself | Everything that runs inside Kubernetes |
| Applied by | A person running `terraform apply`, on purpose | Automatically, whenever Git changes |
| Why | Infrastructure changes are rare and high impact, so a human decides | Application changes are frequent, so they are automated |

## 1. Two ways to create the platform

| | AWS (root module) | Local (`local-kind/`) |
|---|---|---|
| Kubernetes | k3s `v1.36.6+k3s1` on an EC2 server | kind (Kubernetes in Docker) |
| Ingress | Traefik bundled with k3s | Traefik Helm chart 42.4.3 |
| Argo CD | `v3.5.9` from the official `install.yaml` | `v3.5.9` from the argo-cd Helm chart 10.11.7 |
| Root application | follows `argocd/apps` | follows `argocd/local` (addresses `*.127.0.0.1.sslip.io`) |
| Cost | AWS credits | free |
| Tested in CI | `fmt`, `validate`, Checkov | `fmt`, `validate`, Checkov **and a full `apply`, test and `destroy`** |

### AWS provisioning

```mermaid
flowchart TD
  vars["terraform.tfvars: SSH key, admin password, config repo URL (never committed)"] --> tf["terraform plan / apply"]
  tf --> aws["AWS ap-southeast-2: security group, key pair, Elastic IP, EC2 m7i-flex.large"]
  tf --> secrets["random_password: database passwords and signing keys"]
  aws --> boot["First boot: bootstrap.sh (cloud-init)"]
  secrets --> boot
  boot --> k3s["Install k3s"]
  k3s --> ns["Namespaces with Pod Security 'restricted', secrets"]
  ns --> argo["Install Argo CD, check Git every 30 s, ingress"]
  argo --> root["Create the root application"]
  root --> repo["Argo CD reads campusbites-config: argocd/apps"]
  repo --> apps["projects, campusbites-dev, campusbites-prod, monitoring"]
```

| Resource | Details |
|---|---|
| EC2 server | Region **ap-southeast-2 (Sydney)**. Ubuntu 24.04, `m7i-flex.large` (2 vCPUs, 8 GB RAM), 30 GB encrypted gp3 disk, IMDSv2 only. Eligible for the AWS Free plan on accounts created after 15 July 2025 |
| Security group | Port 80 open to everyone, port 22 open to `ssh_allowed_cidrs`, everything outbound |
| Elastic IP | `13.239.160.62`, fixed, so the URLs do not change if the server restarts |
| Key pair | Your public SSH key |
| Random passwords | Database password and signing key for each environment |

`user_data` and `ami` are ignored after creation, so editing the bootstrap never rebuilds the running server. Steps the
bootstrap gained later are applied once by hand (see the infra README, "Changing a running server").

### Local provisioning (kind)

```mermaid
flowchart TD
  tfl["terraform apply (local-kind)"] --> kind["kind cluster, port 80 mapped to the ingress"]
  kind --> tr["Traefik and metrics-server (Helm)"]
  kind --> nsl["Namespaces (restricted) and generated secrets"]
  tr --> argol["Argo CD v3.5.9 (Helm)"]
  nsl --> argol
  argol --> rootl["root application (argocd-apps chart) -> argocd/local"]
  rootl --> appsl["the same projects, dev, prod and monitoring as on AWS"]
```

Needs Docker Desktop with about 6 GB of memory. Steps are in the infra README.

## 2. Commands (PowerShell)

```powershell
terraform init                  # download the providers
terraform fmt -check -recursive # formatting check (also run by CI)
terraform validate              # syntax and consistency check
terraform plan -out tfplan      # show what would change, change nothing
terraform apply tfplan          # make exactly the planned changes
terraform output                # addresses and password commands
terraform destroy               # delete everything Terraform created
```

## 3. State management

Terraform records what it created in `terraform.tfstate`.

- The AWS state is kept **locally** on Shah's laptop. Only one person runs Terraform for AWS.
- The file contains the generated secrets. **Never commit it, never share it.** `.gitignore` excludes it, `terraform.tfvars`, and plan files.
- Back it up somewhere private. If it is lost, Terraform no longer knows about the server and the resources must be deleted by hand in the AWS console.
- For a team, the standard answer is a remote backend with locking: a private, versioned, encrypted S3 bucket with `use_lockfile = true` (the infra README has the exact block). It was left out to keep the project free and small.
- The local kind module has its own separate state in `local-kind/`.

## 4. Cost and teardown

- The server and its public IP use AWS credits for every hour they exist. Check the Billing console regularly.
- Set a billing alert before creating anything.
- When the project is finished: `terraform destroy`, then delete the IAM access key, then look in the EC2 console for leftovers (instances, Elastic IPs, volumes).

## 5. Capacity

The server has 2 vCPUs and 8 GB. CPU requests at rest are about 1 vCPU (k3s, Argo CD, monitoring, dev, prod), about
1.3 vCPU with prod fully scaled out (4 backend and 3 frontend pods). Each environment has a quota (dev: 2 CPU and 3 GiB
of requests, prod: 3 CPU and 4 GiB) so neither can take the whole server.

## 6. Database backups

A CronJob dumps the database daily at 02:00 into `/backups` on the database volume, keeping 7 days of files. A one-off backup:

```bash
kubectl -n campusbites-dev create job --from=cronjob/postgres-backup manual-backup-1
kubectl -n campusbites-dev logs -f job/manual-backup-1
```

**Restore drill** (proves a backup works without touching live data; restores into a scratch database and prints row counts):

```bash
git clone https://github.com/ShahHunain/campusbites-config.git   # once, on the server
kubectl -n campusbites-dev apply -f campusbites-config/apps/campusbites/ops/restore-drill-job.yaml
kubectl -n campusbites-dev logs -f job/postgres-restore-drill
kubectl -n campusbites-dev delete job postgres-restore-drill
```

**What this protects against:** mistakes such as a dropped table or a bad migration.
**What it does not protect against:** losing the server or its disk, because the backups are on the same disk. To copy a dump off the server:

```bash
# on the server
sudo ls /var/lib/rancher/k3s/storage/
sudo cp /var/lib/rancher/k3s/storage/pvc-*_campusbites-prod_data-postgres-0/backups/campusbites-*.sql.gz ~/
sudo chown ubuntu ~/campusbites-*.sql.gz
```
```powershell
# on your laptop
scp -i $HOME\.ssh\campusbites "ubuntu@13.239.160.62:~/campusbites-*.sql.gz" .
```

A production setup would push the dump to object storage (for example an S3 bucket) automatically.
