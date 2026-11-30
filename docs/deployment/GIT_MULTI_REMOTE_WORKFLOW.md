# Multi-Remote Git Workflow (`molika` → `development`)

Standard command template for pushing changes from `molika` to all remotes (`origin`, `superapp-backend`, `superapp-manager`, `superapp-mobile`) and merging into `development`.

> **Important:** `superapp-backend` and `superapp-manager` on GitLab are **subtree splits** of `superapp_backend/` and `superapp_backoffice/`. Always use `pnpm --dir ... push:fintech:*` (or `git subtree push`), never a plain `git push` of the monorepo root.

---

## 1. Commit & Push `molika` to All Remotes

### Monorepo (`superapp-poc` → `origin`, `superapp-backend`, `superapp-manager`)
```powershell
cd d:\Projects\fintect\superapp\superapp-poc
git checkout molika
git add -A
git commit -m "<COMMIT_MESSAGE>"
git push origin molika

pnpm --dir superapp_backend push:fintech:molika
pnpm --dir superapp_backoffice push:fintech:molika
```

### Flutter Super App (`super-app` → `superapp-mobile`)
*(Only needed if `super-app/` has changes.)*
```powershell
cd d:\Projects\fintect\superapp\superapp-poc\super-app
git checkout molika
git add -A
git commit -m "<SUPERAPP_COMMIT_MESSAGE>"
git push superapp-mobile molika
```

---

## 2. Merge `molika` into `development` & Push

### Monorepo (`superapp-poc`)
```powershell
cd d:\Projects\fintect\superapp\superapp-poc
git checkout development
git pull origin development
git merge molika --no-edit
git push origin development

pnpm --dir superapp_backend push:fintech:dev
pnpm --dir superapp_backoffice push:fintech:dev

git checkout molika
```

### Flutter Super App (`super-app`)
*(Only needed if `super-app/` has changes.)*
```powershell
cd d:\Projects\fintect\superapp\superapp-poc\super-app
git checkout development
git pull superapp-mobile development
git merge molika --no-edit
git push superapp-mobile development

git checkout molika
```
