# Jenkins Disk Cleanup & Recovery Runbook

**Incident Date:** 2026-12-01  
**Jenkins URL:** https://app.fintechcenterfsa.com/jenkins/  
**Script Console:** https://app.fintechcenterfsa.com/jenkins/manage/script

---

## 1. Incident Summary & Disk Breakdown

- **Symptom:** Builds stalled at `"Waiting for next available executor"` and timed out after 70 minutes because Jenkins automatically took **`Built-In Node` offline** when free disk space dropped below its **1 GiB** threshold (`0.96 GiB` free).
- **Root Cause:** Jenkins (`/var/jenkins_home`) and Docker share the same **47 GB** LVM partition (`/dev/mapper/ubuntu--vg-ubuntu--lv`, `38 GB` used / `84%` full):
  - **~9.6 GB** — Jenkins `/var/jenkins_home` (`8.64 GiB` in `workspace/.ci-cache` for Flutter Pub & Gradle, `610.5 MiB` `.pnpm-store`, `185 MiB` `war`/`plugins`/`jobs`)
  - **~8.3 GB** — Docker images (`docker system df`: 6 images including `ghcr.io/cirruslabs/flutter:3.44.0`)
  - **~20.0 GB** — Ubuntu OS & other host services

---

## 2. Jenkins Script Console Cleanup Script

Paste and run this in **`https://app.fintechcenterfsa.com/jenkins/manage/script`** (keeps `.ci-cache` so Gradle/Pub packages are not re-downloaded):

```groovy
import jenkins.model.Jenkins

def j = Jenkins.get()
def home = new File('/var/jenkins_home')
def gib = { long b -> String.format('%.2f', b / (1024.0 * 1024.0 * 1024.0)) }
def mib = { long b -> String.format('%.1f', b / (1024.0 * 1024.0)) }

println "Before: free = ${gib(home.usableSpace)} GiB"

// 1. Keep only the latest 3 builds & 1 artifact per job, then rotate immediately
j.allItems(hudson.model.Job).each { job ->
    job.setBuildDiscarder(new hudson.tasks.LogRotator(-1, 3, -1, 1))
    job.logRotate()
    println "Rotated (keep 3): ${job.fullName}"
}

// 2. Clean ALL workspaces (keep only .ci-cache; wipe mobile/, @tmp, @script, etc.)
new File('/var/jenkins_home/workspace').listFiles()?.each { dir ->
    if (!dir.isDirectory()) return
    if (dir.name.contains('@') || dir.name.startsWith('miniapp-validation') || dir.name.startsWith('check-scan-images')) {
        dir.deleteDir()
        println "Deleted workspace: ${dir.name}"
    } else {
        dir.listFiles()?.each { sub ->
            if (sub.name != '.ci-cache') {
                sub.isDirectory() ? sub.deleteDir() : sub.delete()
                println "Cleaned ${dir.name}/${sub.name}"
            }
        }
    }
}

// 3. Clean Jenkins Git/SCM caches & system tmp
['/var/jenkins_home/caches', '/tmp'].each { path ->
    def d = new File(path)
    d.listFiles()?.each { f ->
        f.isDirectory() ? f.deleteDir() : f.delete()
    }
    println "Cleared: ${path}"
}

// 4. Show top-level /var/jenkins_home sizes (>= 10 MiB)
println "\n/var/jenkins_home breakdown:"
home.listFiles()?.each { entry ->
    if (entry.isDirectory()) {
        long bytes = 0
        entry.eachFileRecurse { f -> if (f.isFile()) bytes += f.length() }
        if (bytes >= 10L * 1024L * 1024L) {
            println "  ${mib(bytes)} MiB  ${entry.name}"
        }
    }
}

println "\nAfter: free = ${gib(home.usableSpace)} GiB"

// 5. Bring Built-In Node back online if free space > 1 GiB
def builtIn = j.getComputer('')
if (builtIn != null && builtIn.isOffline() && home.usableSpace > 1024L * 1024L * 1024L) {
    builtIn.setTemporarilyOffline(false, null)
    println "Built-In Node brought back ONLINE."
}
```

### Optional Diagnostics (Read-Only)
Run in Script Console to inspect host disk & Docker usage without SSH:

```groovy
println "df -h /var/jenkins_home /".execute().text
println "docker system df".execute().text
println "docker images --format 'table {{.Repository}}\\t{{.Tag}}\\t{{.Size}}'".execute().text
```

---

## 3. Execution Result (2026-12-01)

| Metric | Before | After |
| --- | --- | --- |
| Free Disk Space | `0.96 GiB` | **`7.24 GiB`** |
| `Built-In Node` Status | `Offline` (below 1 GiB threshold) | **`ONLINE`** |
| Jobs Rotated (keep 3) | 9 jobs (`check-scan-images`, `miniapp-validation*`, `superapp-*-build`) | Rotated |
| Cleared | `mobile/`, `@tmp`, validation workspaces, `/var/jenkins_home/caches`, `/tmp` | Preserved `.ci-cache` (`8,851.0 MiB`) |

### Remaining `/var/jenkins_home` Breakdown
- `workspace` (`.ci-cache`): `8,851.0 MiB`
- `.pnpm-store`: `610.5 MiB`
- `plugins`: `100.7 MiB`
- `war`: `62.8 MiB`
- `jobs`: `21.2 MiB`

---

## 4. Long-Term Action Item
- Request ITD / infrastructure team to expand `/dev/mapper/ubuntu--vg-ubuntu--lv` from **47 GB → 100 GB** so Jenkins, Docker builder images, and OS logs have sufficient headroom during concurrent/release builds.
