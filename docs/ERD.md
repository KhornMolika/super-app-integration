# Entity-Relationship Diagram (ERD)

> Visual overview of the core PostgreSQL tables in `superapp_backend`.  
> For full column definitions and indexes, see [02-domain-model.md](./02-domain-model.md) and [DATABASE_SCHEMA_MASTER_PLAN.md](./architecture/DATABASE_SCHEMA_MASTER_PLAN.md).

```mermaid
erDiagram
  organizations ||--o{ organizations : "parentId"
  organizations ||--o{ staff_profiles : "has staff"
  organizations ||--o{ mini_apps : "owns"

  roles ||--o{ staff_profiles : "assigned to"
  roles }o--o{ permissions : "role_permissions"

  identities ||--o| staff_profiles : "1:1 staff"
  identities ||--o| consumer_profiles : "1:1 consumer"
  identities ||--o{ developer_tokens : "owns PATs"
  identities ||--o{ refresh_tokens : "sessions"

  mini_apps ||--o{ mini_app_versions : "has versions"
  mini_apps ||--o{ mini_app_builds : "has builds"
  mini_apps ||--o{ mini_app_issues : "has issues"
  mini_apps ||--o| mini_app_legal : "terms & privacy"
  mini_apps ||--o{ capability_proposals : "requests"

  superapp_capabilities }o--|| capability_definitions : "supports"
```
