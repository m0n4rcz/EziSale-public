# EziSale — Local-First Multi-Tenant POS, Inventory & Accounting System

[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22.0-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![SQLite](https://img.shields.io/badge/Storage-SQLite_WAL_(node%3Asqlite)-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

**EziSale** is a full-stack, local-first Point of Sale (POS), inventory management, and customer/supplier ledger system engineered for retail & building-materials businesses. It runs **100% locally on `localhost`** with zero external cloud dependencies, powered by Node.js 22's native `node:sqlite` (WAL mode) and a responsive React 18 + TypeScript SPA.

---

## Key Engineering Highlights

- **Zero-Dependency Local Persistence (`node:sqlite` + WAL)**: Each branch operates on an isolated local SQLite database file (`.runtime-data/tenants/<BRANCH>.sqlite`) with Write-Ahead Logging (WAL), atomic transactional commits, and relational projection tables (`customers`, `products`, `pos_documents`, `pos_document_lines`, `inventory_movements`, `debt_entries`).
- **Multi-Tenant Request Isolation (`AsyncLocalStorage`)**: Concurrent branch operations (`CS01`, `CS02`, or dynamically added branches via `TENANT_CODES`) are isolated per-request using Node.js `AsyncLocalStorage` and a dynamic multi-tenant store proxy.
- **Role-Based Access Control (RBAC) & Security Hardening**:
  - Separation of Duties across `owner` (system administrator), `admin` (branch manager), and `cashier` (POS operator).
  - `scrypt` salted password/PIN hashing with `timingSafeEqual` verification, HS256 JWT authentication with persistent `tokenVersion` revocation, and per-account + per-IP brute-force lockout protection.
- **Immutable Accounting & Inventory Invariants**:
  - Double-entry style customer/supplier debt ledger with overpayment/credit balance tracking and FIFO settlement allocation.
  - Optimistic concurrency control (`revision` / `version` checks) and HTTP `ETag` / `304 Not Modified` caching.
  - Revision lineage for completed invoice adjustments and partial/full sales returns with automatic stock and cashbook reconciliation.
- **Vector PDF & Print Template Engine**:
  - Customizable print templates for Sales Invoices, Quotes, Return Receipts, Payment Receipts, Debt Statements, and Customer History.
  - High-fidelity PDF rendering powered by Playwright Chromium (`htmlPdfService.js`) with client-side preview parity.
- **Built-in OLAP Analytics ETL**:
  - One-command export (`npm run analytics:export`) from local SQLite tenant stores to a DuckDB-ready Star Schema with pre-built SQL queries (Daily Margins, Debt Aging, Pareto 80/20, RFM Segmentation).

---

## Architecture Overview

```mermaid
flowchart LR
    subgraph Client["React 18 + TypeScript + Vite SPA"]
        POS["POS & Multi-Tab Cart"]
        Mgmt["Inventory, Customers, Cashbook & Reports"]
        PrintUI["Print Template Editor & PDF Preview"]
    end

    subgraph Server["Node.js 22 ESM Server (http://127.0.0.1:3001)"]
        Router["REST API + JWT RBAC + ETag Cache"]
        ALS["AsyncLocalStorage Tenant Context"]
        Store["PosDocumentsStore (Accounting & Stock Engine)"]
        PDF["Playwright Vector PDF Engine"]
    end

    subgraph Storage["Local SQLite WAL Storage (.runtime-data/tenants/)"]
        DB1[("CS01.sqlite\n(Chi nhánh Trung tâm)")]
        DB2[("CS02.sqlite\n(Chi nhánh Thủ Đức)")]
        DBAdmin[("ADMIN.sqlite\n(System Control)")]
    end

    Client -->|HTTP / JSON + SSE Heartbeat| Router
    Router --> ALS
    ALS --> Store
    Router --> PDF
    Store -->|Atomic SQLite Transactions| Storage
```

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, TypeScript 5, Vite 6, Tailwind CSS 3, React Icons |
| **Backend** | Node.js 22 (ESM, native `node:http` & `node:sqlite`), `jsonwebtoken`, `scrypt` |
| **Printing & Export** | Playwright (Chromium headless PDF), `jsPDF`, `html2canvas`, `adm-zip` |
| **Analytics (OLAP)** | Star Schema CSV ETL + DuckDB SQL (`analytics/`) |
| **Testing & CI** | Vitest, Testing Library, JSDOM, GitHub Actions CI |

---

## Quick Start (Localhost)

### Prerequisites
- **Node.js >= 22.0.0** (required for built-in `node:sqlite`)
- **npm >= 10**

### 1. Install Dependencies
```bash
npm install
```

### 2. (Optional) Configure Environment
```bash
cp .env.example .env
```
By default, EziSale runs on `http://127.0.0.1:3001` with zero configuration required.

### 3. Seed Local Demo Data (Optional)
Populate `CS01` and `CS02` with realistic products, customers, invoices, and debt ledgers:
```bash
npm run seed
```

### 4. Run the Application

**Option A — Single-Server Localhost Mode (Recommended):**
Build the frontend bundle and serve both the SPA and API from one local Node.js server:
```bash
npm run build
npm start
```
Open **[http://127.0.0.1:3001](http://127.0.0.1:3001)** in your browser.

**Option B — Development Mode (Hot Reload):**
Run the backend API and Vite dev server in two terminals:
```bash
# Terminal 1: Backend API (http://127.0.0.1:3001)
npm run server:start

# Terminal 2: Vite Frontend (http://localhost:5173, proxies /api -> 127.0.0.1:3001)
npm run dev
```

---

## Demo Accounts (Local Development)

When running in local development mode (`NODE_ENV !== 'production'`), the following demo accounts are provisioned automatically:

| Branch | Role | Username | Password | Quick PIN |
| :--- | :--- | :--- | :--- | :--- |
| **System (`ADMIN`)** | System Owner | `owner` | `demo_owner_pass` | `9999` |
| **CS01 — Chi nhánh Trung tâm** | Branch Admin | `admin_cs01` | `demo_cs01_pass` | `6868` |
| **CS01 — Chi nhánh Trung tâm** | Cashier | `cashier_cs01` | `demo_cs01_pass` | `1111` |
| **CS02 — Chi nhánh Thủ Đức** | Branch Admin | `admin_cs02` | `demo_cs02_pass` | `8686` |
| **CS02 — Chi nhánh Thủ Đức** | Cashier | `cashier_cs02` | `demo_cs02_pass` | `2222` |

> All default credentials can be overridden via environment variables in `.env` (see `.env.example`).

---

## Running Tests & Typechecking

```bash
# TypeScript typecheck
npx tsc -b

# Production bundle build
npm run build

# Run CI automated test suite
npm run test:ci
```

---

## Project Structure

```text
.
├── src/
│   ├── components/         # Reusable UI components, POS modals, mobile sheets
│   ├── pages/              # POS Sales, Returns, Inventory, Customers, Cashbook, Reports, Staff
│   ├── lib/                # API client, domain logic, print template engine
│   ├── server/
│   │   ├── index.js        # Local HTTP server, static SPA serving, SSE heartbeat, security headers
│   │   ├── routes/         # REST API endpoints & RBAC middleware
│   │   ├── services/       # Auth (scrypt/JWT), PDF rendering, Excel export
│   │   └── store/          # Multi-tenant store manager, SQLite WAL persistence, accounting engine
│   └── test/               # Unit, integration, RBAC, and UI regression tests
├── analytics/              # DuckDB OLAP ETL script & analytical SQL queries
├── scripts/                # Local mock database seeding utilities
├── tools/                  # Local desktop launcher scripts
└── public/                 # Static assets, fonts, icons
```

---

## Documentation

- [Business Rules & Accounting Invariants](./business_rules.md)
- [Product Specification](./PRODUCT.md)
- [OLAP Analytics Guide](./analytics/README.md)

---

## License

This project is licensed under the [MIT License](./LICENSE).
