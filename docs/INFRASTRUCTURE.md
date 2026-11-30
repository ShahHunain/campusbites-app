# Infrastructure

Two tools, two jobs. Do not mix them up when you explain the project.

| | Terraform (`campusbites-infra`) | Argo CD (`campusbites-config`) |
|---|---|---|
| Manages | The AWS server and what it needs to exist | Everything that runs inside Kubernetes |
| Applied by | A person running `terraform apply`, on purpose | Automatically, whenever Git changes |
| Why | Infrastructure changes are rare and high impact, so a human decides | Application changes are frequent, so they are automated |

## 1. What Terraform creates

```mermaid
flowchart TD
  vars["terraform.tfvars: SSH key, admin password, config repo URL"] --> tf["terraform apply"]
  tf --> aws["AWS: security group, key pair, Elastic IP, EC2 server"]
  tf --> secrets["Generated secrets: database passwords and signing keys"]
  aws --> boot["First boot: the bootstrap script runs"]
  secrets --> boot
  boot --> k3s["Install k3s (Kubernetes)"]
  k3s --> ns["Create namespaces and secrets"]
  ns --> argo["Install Argo CD"]
  argo --> root["Create the root application"]
  root --> repo["Argo CD reads the config repo"]
  repo --> apps["Deploys dev and prod (and monitoring once it is added)"]
```

| Resource | Details |
|---|---|
| EC2 server | Region `ap-south-1` (Mumbai, the closest to Pakistan; AWS lists M7i-flex as available there). Ubuntu 24.04, `m7i-flex.large` (2 CPUs, 8 GB RAM), 30 GB encrypted gp3 disk, IMDSv2 only. AWS lists this size as eligible for the Free plan on accounts created after 15 July 2025 |
| Security group | Port 80 open to everyone, port 22 open to `ssh_allowed_cidrs`, everything outbound |
| Elastic IP | A fixed public address, so the URLs do not change if the server restarts |
| Key pair | Your public SSH key |
| Random passwords | Four generated values: database password and signing key for each environment |

The bootstrap script (`bootstrap.sh.tftpl`) installs k3s `v1.36.6+k3s1`, creates the `campusbites-dev` and `campusbites-prod` namespaces with their secrets, installs Argo CD `v3.5.9` (checks Git every 30 seconds), exposes the Argo CD page, and creates the root application that points at the config repo.

## 2. Commands

```bash
terraform init        # download the providers
terraform fmt -check  # formatting check (also run by CI)
terraform validate    # syntax and consistency check
terraform plan        # show what would change, change nothing
terraform apply       # make the changes (asks for confirmation)
terraform destroy     # delete everything Terraform created
```

## 3. State management

Terraform records what it created in `terraform.tfstate`.

- This project keeps the state **locally** on one laptop. Only one person runs Terraform.
- The file contains the generated secrets. **Never commit it, never share it.** `.gitignore` excludes it.
- Back it up somewhere private. If it is lost, Terraform no longer knows about the server and the resources must be deleted by hand in the AWS console.
- For a team, the standard answer is a remote backend (an S3 bucket with locking). It was left out to keep the project small.

## 4. Cost and teardown

- The server and its public IP use AWS credits for every hour they exist. Check the Billing console daily.
- Set a billing alert before creating anything.
- When the project is finished: `terraform destroy`, then delete the IAM access key, then look in the EC2 console for leftovers (instances, Elastic IPs).

## 5. Database backups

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
# on your laptop
scp -i ~/.ssh/campusbites "ubuntu@SERVER_IP:~/campusbites-*.sql.gz" .
```

A production setup would push the dump to object storage (for example an S3 bucket) automatically.
