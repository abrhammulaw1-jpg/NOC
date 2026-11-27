# NOC Logistics Platform — Unified Monorepo

One shared backend, one relational database schema, and three connected client platforms:

- `/backend` + `/server.ts` — Express REST API (`/api/v1/*`), JWT + Refresh Token Auth, RBAC, ETB Payment Escrow (Chapa, Telebirr, Bank Transfer), Audit Logs, Backups, and Real-Time WebSocket Hub (`/ws`).
- `/database/schema.sql` — Canonical PostgreSQL DDL schema shared across all modules.
- `/src/website` (documented in `/website`) — Responsive React + TypeScript Public Marketplace, Shipper/Driver Workspace, and Ethiopia Corridor GPS Map.
- `/src/admin` (documented in `/admin`) — Secure Admin-Only Control Panel for Verification, ETB Escrow Release, Reports, Audit Logs, and Backups.
- `/android` — Complete Kotlin + Jetpack Compose Android Studio project for Shippers and Drivers connecting to `/api/v1/*` and `/ws`.
- `/docs/API_SPECIFICATION.md` — Unified REST & WebSocket contract.
