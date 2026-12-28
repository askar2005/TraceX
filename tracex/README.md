<div align="center">

<img src="docs/assets/tracex-banner.svg" alt="TraceX — Follow the Money. Uncover the Network." width="100%" />

<br />
<br />

# TraceX

**Follow the Money. Uncover the Network.**

*Transforming complex financial transactions into explainable, evidence-backed investigations through graph intelligence and machine learning.*

<br />

[![React](https://img.shields.io/badge/React-18.3-61DAFB?style=flat-square&logo=react&logoColor=0A0A07)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?style=flat-square&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![PostgreSQL](https://img.shields.io/badge/Neon_PostgreSQL-SQLAlchemy_2.x-4169E1?style=flat-square&logo=postgresql&logoColor=white)](https://neon.tech/)
[![NetworkX](https://img.shields.io/badge/NetworkX-MultiDiGraph-77816B?style=flat-square)](https://networkx.org/)
[![Scikit-learn](https://img.shields.io/badge/Scikit--learn-Isolation_Forest-F7931E?style=flat-square&logo=scikitlearn&logoColor=white)](https://scikit-learn.org/)
[![Gemini API](https://img.shields.io/badge/Gemini_API-Investigation_Copilot-829BB9?style=flat-square&logo=googlegemini&logoColor=white)](https://ai.google.dev/)

<br />

[Overview](#project-overview) • [Architecture](#system-architecture) • [Algorithms & ML](#algorithms-and-machine-learning) • [Setup](#installation-and-local-setup) • [Live Demo](#live-demonstration-guide) • [API Docs](#api-documentation)

</div>

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [The Problem](#the-problem)
3. [Our Solution](#our-solution)
4. [Key Features](#key-features)
5. [System Architecture](#system-architecture)
6. [End-to-End Workflow](#end-to-end-workflow)
7. [Algorithms and Machine Learning](#algorithms-and-machine-learning)
8. [Sample Transaction Investigation](#sample-transaction-investigation)
9. [Technology Stack](#technology-stack)
10. [Application Screenshots](#application-screenshots)
11. [Project Directory Structure](#project-directory-structure)
12. [Installation and Local Setup](#installation-and-local-setup)
13. [Environment Variables](#environment-variables)
14. [CSV Dataset Format](#csv-dataset-format)
15. [Live Demonstration Guide](#live-demonstration-guide)
16. [API Documentation](#api-documentation)
17. [Security and Responsible AI](#security-and-responsible-ai)
18. [Testing and Evaluation](#testing-and-evaluation)
19. [Innovation and Impact](#innovation-and-impact)
20. [Future Roadmap](#future-roadmap)
21. [Team and Hackathon](#team-and-hackathon)
22. [License and Disclaimer](#license-and-disclaimer)

---

## Project Overview

**TraceX** is an investigation-first Anti-Money-Laundering (AML) and Financial Intelligence Platform built for the **Horizon 2.0 Hackathon (PS05 — Anti-Money-Laundering Investigation Tool)**. Instead of surfacing opaque, isolated risk alerts, TraceX models financial activity as a directed multigraph, runs multi-pattern graph and behavioural anomaly detection, and links every alert to reproducible transaction evidence inside an end-to-end case management workspace.

- **Who it is built for**: AML investigators, financial crime analysts, compliance teams, and fraud operations engineers.
- **Why graph-based investigation matters**: Money laundering relies on multi-account topologies—layering chains, round-trip cycles, rapid pass-throughs, and fan-in/fan-out aggregation—that row-by-row rules fail to connect.
- **How TraceX differs**: Every alert carries exact database transaction IDs, timestamps, amounts, algorithm versions, missing information prompts, and plausible legitimate explanations so human investigators remain in full control.

---

## The Problem

Conventional rule-based transaction monitoring systems struggle with modern financial crime patterns:

- **Isolated transaction analysis**: Evaluating single transfers in isolation misses multi-hop obfuscation across intermediary accounts.
- **Hidden entity relationships**: Shared counterparties and indirect intermediaries are invisible in flat ledger tables.
- **Circular and rapid layering**: Funds split, bounced, or routed back to an origin account within minutes often stay below static single-transaction thresholds.
- **High false-positive fatigue**: Alerts without structural context force analysts to manually reconstruct money trails across spreadsheets.
- **Lack of explainable evidence**: Black-box scores rarely tell an investigator *which* transactions caused the flag or *what* legitimate explanations to check first.

---

## Our Solution

TraceX unifies data ingestion, graph analytics, unsupervised machine learning, and case investigation in one cohesive platform:

1. **Validated Ingestion**: Decimal-safe CSV import with schema checks, duplicate detection, and deterministic synthetic dataset generation.
2. **Dynamic Graph Construction**: Builds a NetworkX `MultiDiGraph` over active PostgreSQL transactions, preserving parallel transfers between accounts.
3. **Hybrid Detection Engine**: Combines five independent detectors—Layering, Circular Cycles, Rapid Fund Movement, Fan-In/Fan-Out, and Isolation Forest behavioural anomaly detection.
4. **Explainable Risk Scoring**: Aggregates component scores without double-counting overlapping evidence and outputs a 0–100 investigation priority score.
5. **Interactive Graph Explorer**: Cytoscape.js network visualization with pattern highlighting, shortest-path tracing, subgraph isolation, and money-flow replay.
6. **Investigation Workspace & AI Copilot**: Case management, investigator notes, ReportLab PDF dossiers, What-If simulation, and a Gemini-powered AI Copilot grounded strictly in verified database records.

> **Important**: Suspicious indicators and risk scores generated by TraceX highlight investigation candidates for qualified human review. They are **not** proof of money laundering or legal determinations of wrongdoing.

---

## Key Features

| Feature | Description | Implementation Status |
| :--- | :--- | :--- |
| **CSV Transaction Ingestion** | Upload CSV files with UTF-8 validation, positive decimal parsing, and error reports | Implemented |
| **Schema Validation & Deduplication** | Validates required columns, distinct sender/receiver, ISO timestamps, and `external_tx_id` uniqueness | Implemented |
| **Synthetic Dataset Generator** | Generates reproducible ~30-account, ~150-transaction demo datasets + downloadable CSV | Implemented |
| **Interactive Graph Explorer** | Cytoscape.js canvas with zoom/pan/fit, node/edge inspection, depth isolation, and replay | Implemented |
| **Circular Transaction Detection** | Directed cycle detection (`A -> B -> C -> A`) with amount consistency and duration metrics | Implemented |
| **Multi-Hop Layering Analysis** | Chronological DFS path discovery with configurable hop count, time window, and retention ratio | Implemented |
| **Fan-In & Fan-Out Detection** | Identifies concentration (many-to-one) and dispersion (one-to-many) hubs within time windows | Implemented |
| **Rapid Fund Movement Detection** | Flags quick pass-through transfers with high forwarding ratios and short time gaps | Implemented |
| **Isolation Forest Anomaly Detection** | Unsupervised outlier detection over 6 per-account behavioural features (skips gracefully if `< 6` accounts) | Implemented |
| **Explainable Risk Scoring** | Weighted 0–100 scoring with convergence boost, severity tiers, and non-double-counting buckets | Implemented |
| **Transaction Management** | Search, date/amount/type filters, sorting, pagination, detail drawer, single & bulk soft deletion | Implemented |
| **What-If Investigation Simulator** | Analytical-only simulation excluding selected transactions without mutating database records | Implemented |
| **Alerts & Investigation Cases** | Alert triage, case creation, status workflow (`OPEN`, `UNDER_REVIEW`, `ESCALATED`, `CLOSED`), case notes | Implemented |
| **AI Investigation Copilot** | Gemini API assistant grounded in verified account, alert, and case context (with deterministic fallback) | Implemented |
| **PDF Evidence Reporting** | ReportLab PDF case dossier export with metadata, linked evidence tables, and investigator notes | Implemented |
| **Role-Based Authentication & Audit Logs** | JWT auth, Argon2 password hashing (`pwdlib`), `ADMIN` / `INVESTIGATOR` RBAC, and `AuditLog` trail | Implemented |
| **Real-Time Streaming Ingestion** | Kafka/webhook streaming pipeline for live bank feeds | Planned |

---

## System Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend (React + TypeScript + Vite)"]
        UI["Pages: Overview, Transactions, Graph Explorer, Risk Analytics, Alerts, Cases, Copilot, Import"]
        CY["Cytoscape.js Graph Canvas"]
        EC["Apache ECharts Visualizations"]
        API_CLIENT["Axios Client (JWT Interceptor)"]
    end

    subgraph Server["Backend (FastAPI + Python 3.11+)"]
        ROUTES["REST API Routers (/api/* & /api/v1/transactions/*)"]
        AUTH["JWT Auth & RBAC (pwdlib Argon2)"]
        INGEST["CSV Validation & Synthetic Generator"]
        GRAPH["NetworkX MultiDiGraph Engine"]
        DETECT["5 AML Detectors + Isolation Forest"]
        RISK["Explainable Risk Scoring Engine"]
        CASE["Investigation & ReportLab PDF Service"]
        AI["Gemini AI Copilot Service"]
    end

    subgraph Storage["Persistence"]
        NEON[("Neon Serverless PostgreSQL\n(SQLAlchemy 2.x + Alembic)")]
        GEMINI["Google Gemini API"]
    end

    UI --> API_CLIENT
    CY --> UI
    EC --> UI
    API_CLIENT -->|HTTPS / JSON| ROUTES
    ROUTES --> AUTH
    ROUTES --> INGEST
    ROUTES --> GRAPH
    ROUTES --> CASE
    ROUTES --> AI
    INGEST --> NEON
    GRAPH --> NEON
    GRAPH --> DETECT
    DETECT --> RISK
    RISK --> NEON
    CASE --> NEON
    AI --> NEON
    AI -->|Verified Context Only| GEMINI
```

---

## End-to-End Workflow

```mermaid
flowchart LR
    A["CSV Upload / Synthetic Demo"] --> B["Schema & Decimal Validation"]
    B --> C["PostgreSQL Storage\n(Transactions & Accounts)"]
    C --> D["NetworkX MultiDiGraph\nConstruction"]
    D --> E["Graph Pattern Detection\n(Layering, Cycles, Rapid, Fan-In/Out)"]
    D --> F["Feature Engineering\n(6 Behavioural Metrics)"]
    F --> G["Isolation Forest\n(If >= 6 Accounts)"]
    E --> H["Explainable Risk Scoring\n(0-100 + Severity)"]
    G --> H
    H --> I["Structured Alerts &\nAccount Risk Update"]
    I --> J["Graph Explorer, Case Workspace,\nAI Copilot & PDF Export"]
```

1. **CSV Upload & Validation**: Validates required columns, positive `Decimal` amounts, distinct sender/receiver accounts, ISO-8601 timestamps, and skips duplicate `transaction_id` values.
2. **Storage & Account Mapping**: Persists `Transaction` records linked to `Account` entities and an `ImportBatch` summary in Neon PostgreSQL.
3. **Graph Construction**: Builds a `networkx.MultiDiGraph` over all active (`deleted_at IS NULL`) transactions.
4. **Pattern & ML Analysis**: Runs the four graph detectors plus Scikit-learn `IsolationForest` (automatically skipped with an explicit warning if fewer than 6 accounts exist).
5. **Risk Scoring & Alerts**: Computes non-double-counted 0–100 priority scores, persists `Alert` records with structured JSONB evidence, and updates `Account.risk_score` and `Account.risk_level`.
6. **Investigation & Reporting**: Analysts inspect patterns in Cytoscape.js, simulate removals via What-If, query Gemini Copilot, manage cases, and export PDF reports.

---

## Algorithms and Machine Learning

<details>
<summary><strong>Click to expand detailed technical documentation of Graph, ML, and Risk Scoring algorithms</strong></summary>

### Graph Analytics (`backend/app/graph/builder.py` & `backend/app/detection/`)

| Algorithm | Purpose | Input & Working Principle | Output & Limitations |
| :--- | :--- | :--- | :--- |
| **Directed Multigraph** | Preserve every transfer between accounts | `nx.MultiDiGraph` where nodes = `account_number` and directed edges carry `transaction_id`, `amount`, `currency`, `transaction_time`, `channel`. Filters `deleted_at IS NULL`. | Full network or Cytoscape.js JSON elements. Isolated zero-degree nodes are pruned in full-network view when edges exist. |
| **Multi-Hop Layering (DFS)** | Detect obfuscation chains | Time-ordered Depth-First Search (`min_hops=3`, `max_hops=6`, `time_window_hours=72`, `min_retention_ratio=0.65`, capped at 50 findings). Ensures chronological ordering and plausible forwarding amounts. | `DetectionFinding(pattern_type="LAYERING")` with full path, retention ratio, and duration. Legitimate supply-chain sweeps can resemble layering without invoice context. |
| **Cycle Detection** | Detect round-trip transfers (`A -> B -> C -> A`) | Enumerates directed cycles via `nx.simple_cycles(simple_g, length_bound=6)` for cycles of length 3–6 qualifying above `min_amount`, capped at 50 findings. | `DetectionFinding(pattern_type="CIRCULAR")` with cycle accounts, duration, amount consistency, and repeat count. Bilateral refunds or netting can trigger cycles. |
| **Rapid Fund Movement** | Identify quick pass-through intermediaries | Compares sorted incoming and outgoing edges per node within `max_window_minutes=60` and `min_forwarding_ratio=0.75` (up to `1.05`). | `DetectionFinding(pattern_type="RAPID_MOVEMENT")` with incoming/outgoing amounts, time gap in minutes, and forwarding ratio. Payment processors/escrows may exhibit similar timing. |
| **Fan-In / Fan-Out** | Detect aggregation and dispersion hubs | Sliding time-window (`time_window_hours=72`) over unique incoming senders or outgoing receivers (`counterparty_threshold=4`). | `DetectionFinding(pattern_type="FAN_IN" \| "FAN_OUT")` with unique counterparty count and total volume. Payroll or merchant settlements can resemble fan patterns. |
| **Ego Subgraph & Shortest Path** | Focus investigations and trace indirect links | Breadth-first k-hop neighborhood expansion (`extract_account_subgraph`, `depth=1..4`), `nx.shortest_path`, and `nx.node_connected_component` on undirected view. | Subgraph Cytoscape elements, common intermediaries, shared counterparties, and shortest directed path. |

### Machine Learning (`backend/app/detection/anomaly.py`)

- **Model**: `sklearn.ensemble.IsolationForest(contamination=0.1, random_state=42, n_estimators=100)`
- **Why Unsupervised Isolation Forest**: Real-world AML datasets rarely have complete ground-truth fraud labels. Isolation Forest isolates statistical outliers via random feature partitioning without requiring labeled crime examples.
- **Extracted Per-Account Features (6 dimensions)**:
  1. Total transaction count (`in_edges + out_edges`)
  2. Average transaction amount
  3. Total incoming volume
  4. Total outgoing volume
  5. Unique counterparty count
  6. Absolute net flow imbalance (`|incoming - outgoing|`)
- **Insufficient Data Handling**: If the active graph contains fewer than **6 accounts**, Isolation Forest is skipped with an explicit `ml_warning` while graph-based detectors still execute.
- **Limitation**: An anomaly score reflects statistical deviation from dataset peers—not proof of financial crime.

### Explainable Risk Scoring (`backend/app/risk/scoring.py`)

Each detection finding is mapped to a pattern bucket with demonstration weights (`DEFAULT_WEIGHTS`):

- `LAYERING`: **25%**
- `CIRCULAR`: **25%**
- `RAPID_MOVEMENT`: **20%**
- `FAN_IN_OUT` (max of `FAN_IN` / `FAN_OUT`): **20%**
- `ANOMALY`: **10%**

To avoid double-counting overlapping alerts in the same category, only the **maximum** weighted score per bucket is retained per account (primary account `1.0x`, secondary involved accounts `0.7x`). A convergence boost of `min(25.0, (active_buckets - 1) * 10.0)` is added when multiple independent patterns converge on the same account, and the final score is clamped to `[0, 100]` (`max(weighted_sum + convergence_boost, max_single * 0.75)`):

- **CRITICAL**: `>= 85.0`
- **HIGH**: `65.0 – 84.99`
- **MEDIUM**: `35.0 – 64.99`
- **LOW**: `< 35.0`

</details>

---

## Sample Transaction Investigation

*Note: The following example uses illustrative synthetic data to demonstrate circular pattern detection.*

Suppose an investigator imports three transfers:

- `ACC-001` → `ACC-002`: **INR 50,000** (`10:00 UTC`)
- `ACC-002` → `ACC-003`: **INR 48,000** (`10:03 UTC`)
- `ACC-003` → `ACC-001`: **INR 47,000** (`10:10 UTC`)

```mermaid
graph LR
    A["ACC-001"] -->|"INR 50,000"| B["ACC-002"]
    B -->|"INR 48,000"| C["ACC-003"]
    C -->|"INR 47,000"| A
```

**Why TraceX flags this for review**:
1. **Circular Flow (`CIRCULAR`)**: Funds return to `ACC-001` across 3 accounts within 10 minutes with a `94.0%` (`47,000 / 50,000`) amount consistency ratio.
2. **Rapid Pass-Through (`RAPID_MOVEMENT`)**: `ACC-002` forwards `96.0%` of incoming funds within 3 minutes.
3. **Structured Evidence**: TraceX attaches the exact transaction IDs, timestamps, missing information (e.g., commercial rationale, beneficial ownership), and plausible legitimate explanations (e.g., bilateral trade netting or refunds) for investigator triage.

---

## Technology Stack

| Category | Technologies |
| :--- | :--- |
| **Frontend** | React 18, TypeScript 5.6, Vite 5, Tailwind CSS 3, React Router 6, Axios, Cytoscape.js 3.30, Apache ECharts 5.5, Lucide React |
| **Backend** | Python 3.11+, FastAPI, Pydantic v2, Pydantic Settings, Uvicorn, ReportLab |
| **Database & ORM** | Neon Serverless PostgreSQL, SQLAlchemy 2.x, Alembic, Psycopg 3 |
| **Graph Analytics** | NetworkX (`MultiDiGraph`), Pandas, NumPy |
| **Machine Learning** | Scikit-learn (`IsolationForest`) |
| **AI Integration** | Google Gemini API (`google-genai`) |
| **Security** | PyJWT, `pwdlib[argon2]`, Role-Based Access Control (`ADMIN`, `INVESTIGATOR`), Audit Logging |
| **Testing** | Pytest, FastAPI `TestClient`, TypeScript (`tsc --noEmit`) |

---

## Application Screenshots

> Screenshots are not yet committed to the repository. Capture and place them in `docs/assets/screenshots/` using the checklist below before final submission:

- [ ] `docs/assets/screenshots/01-overview-dashboard.png` — Investigation Overview
- [ ] `docs/assets/screenshots/02-transactions.png` — Transactions Explorer & Bulk Delete
- [ ] `docs/assets/screenshots/03-graph-explorer.png` — Cytoscape.js Graph Explorer
- [ ] `docs/assets/screenshots/04-risk-analytics.png` — Risk Analytics
- [ ] `docs/assets/screenshots/05-alerts.png` — Suspicious Alerts & Evidence
- [ ] `docs/assets/screenshots/06-investigations.png` — Investigation Case Workspace
- [ ] `docs/assets/screenshots/07-ai-copilot.png` — Gemini AI Investigation Copilot
- [ ] `docs/assets/screenshots/08-data-import.png` — CSV Data Import & Demo Mode

---

## Project Directory Structure

```text
tracex/
├── backend/
│   ├── alembic/
│   │   ├── versions/
│   │   │   ├── 0001_initial_schema.py          # Core 9-table schema
│   │   │   └── 0002_transaction_soft_delete.py # Soft-delete columns & index
│   │   └── env.py
│   ├── app/
│   │   ├── ai/copilot_service.py               # Gemini AI Copilot + deterministic fallback
│   │   ├── core/                               # Config, JWT/Argon2 security, RBAC deps
│   │   ├── database/                           # SQLAlchemy base & session management
│   │   ├── detection/                          # 5 detectors + unified detection engine
│   │   ├── graph/builder.py                    # NetworkX MultiDiGraph & subgraph engine
│   │   ├── models/                             # SQLAlchemy 2.x ORM models
│   │   ├── reporting/pdf_report.py             # ReportLab PDF dossier generator
│   │   ├── risk/scoring.py                     # Explainable risk scoring engine
│   │   ├── routes/                             # FastAPI REST endpoints
│   │   ├── schemas/                            # Pydantic v2 request/response schemas
│   │   ├── services/                           # CSV ingestion, synthetic generator, audit
│   │   └── main.py                             # FastAPI entrypoint & startup check
│   ├── scripts/seed.py                         # Secure runtime seed script
│   ├── tests/                                  # Pytest unit & integration suite
│   ├── .env.example
│   ├── alembic.ini
│   └── requirements.txt
├── datasets/
│   ├── synthetic_transactions.csv              # Generated synthetic CSV sample
│   └── tracex_demo_dataset.csv                 # Reproducible ~150-tx live demo CSV
├── docs/
│   └── assets/
│       ├── tracex-banner.svg
│       └── tracex-logo.svg
├── frontend/
│   ├── src/
│   │   ├── components/                         # AppLayout, UI kit, ECharts, Cytoscape
│   │   ├── hooks/useAuth.tsx                   # Auth context & protected routes
│   │   ├── pages/                              # 12 routed application pages
│   │   ├── services/api.ts                     # Typed Axios API client
│   │   ├── types/index.ts                      # TypeScript domain interfaces
│   │   ├── App.tsx                             # Code-split React Router configuration
│   │   └── index.css                           # Dark olive/charcoal design tokens
│   ├── .env.example
│   ├── package.json
│   ├── tailwind.config.js
│   └── vite.config.ts
├── .gitignore
└── README.md
```

---

## Installation and Local Setup

### Prerequisites

- **Python** 3.11+
- **Node.js** 20+ and **npm**
- A **Neon Serverless PostgreSQL** database connection string
- *(Optional)* A **Google Gemini API Key** for AI Copilot responses (falls back to deterministic evidence summaries when unset)

### 1. Backend Setup (Windows PowerShell)

```powershell
cd tracex\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `tracex\backend\.env` with your Neon `DATABASE_URL` and a strong `JWT_SECRET_KEY`. Then run migrations, seed demo accounts/data, and start FastAPI:

```powershell
alembic upgrade head
$env:SEED_ADMIN_PASSWORD = "ChooseAStrongAdminPassword!"
$env:SEED_INVESTIGATOR_PASSWORD = "ChooseAStrongInvestigatorPassword!"
python scripts\seed.py
uvicorn app.main:app --reload --port 8000
```

### 2. Backend Setup (Linux / macOS)

```bash
cd tracex/backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env with DATABASE_URL and JWT_SECRET_KEY
alembic upgrade head
SEED_ADMIN_PASSWORD="ChooseAStrongAdminPassword!" \
SEED_INVESTIGATOR_PASSWORD="ChooseAStrongInvestigatorPassword!" \
python scripts/seed.py
uvicorn app.main:app --reload --port 8000
```

### 3. Frontend Setup (Windows PowerShell / Linux / macOS)

```powershell
cd tracex\frontend
Copy-Item .env.example .env   # Use `cp .env.example .env` on Linux/macOS
npm install
npm run dev
```

### Local URLs

- **Frontend Application**: `http://localhost:5173`
- **Backend API Base**: `http://localhost:8000/api`
- **Swagger UI**: `http://localhost:8000/docs`
- **ReDoc**: `http://localhost:8000/redoc`

---

## Environment Variables

> `.env` files are excluded from Git via `.gitignore`. Never commit real credentials or API keys.

### Backend (`tracex/backend/.env`)

| Variable | Description | Example Placeholder |
| :--- | :--- | :--- |
| `DATABASE_URL` | Neon PostgreSQL connection string | `postgresql+psycopg://USER:PASSWORD@HOST/neondb?sslmode=require` |
| `JWT_SECRET_KEY` | Secret key for signing JWT bearer tokens | `replace-with-a-secure-random-64-char-secret` |
| `JWT_ALGORITHM` | JWT signing algorithm | `HS256` |
| `JWT_ACCESS_TOKEN_EXPIRE_MINUTES` | Token lifetime in minutes | `480` |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins | `http://localhost:5173,http://127.0.0.1:5173` |
| `GEMINI_API_KEY` | Google Gemini API key *(optional)* | `your-gemini-api-key` |
| `GEMINI_MODEL` | Gemini model identifier | `gemini-2.5-flash` |
| `MAX_UPLOAD_SIZE_MB` | Maximum CSV upload size in MB | `25` |
| `SEED_ADMIN_EMAIL` | Seed script admin email | `admin@tracex.local` |
| `SEED_ADMIN_PASSWORD` | Seed script admin password (generated if empty) | `""` |
| `SEED_INVESTIGATOR_EMAIL` | Seed script investigator email | `investigator@tracex.local` |
| `SEED_INVESTIGATOR_PASSWORD` | Seed script investigator password (generated if empty) | `""` |

### Frontend (`tracex/frontend/.env`)

| Variable | Description | Example Placeholder |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | Backend API base URL (uses Vite `/api` proxy if omitted) | `http://localhost:8000/api` |
| `VITE_APP_NAME` | Application display name | `TraceX` |

---

## CSV Dataset Format

TraceX requires UTF-8 CSV files with the exact header:

```csv
transaction_id,sender_account,receiver_account,amount,currency,transaction_time,transaction_type,channel,status
SYN-DEMO-001,ACC-101,ACC-102,150000.00,INR,2026-12-20T10:00:00Z,WIRE,RTGS,COMPLETED
SYN-DEMO-002,ACC-102,ACC-103,144000.00,INR,2026-12-20T10:04:00Z,WIRE,RTGS,COMPLETED
SYN-DEMO-003,ACC-103,ACC-101,141000.00,INR,2026-12-20T10:12:00Z,WIRE,RTGS,COMPLETED
```

### Validation Rules (`backend/app/services/ingestion_service.py`)

- **`transaction_id`**: Required unique string; duplicates within the CSV or already in PostgreSQL are skipped and logged.
- **`sender_account` / `receiver_account`**: Required strings; must be distinct (`sender_account != receiver_account`). Missing `Account` records are auto-created.
- **`amount`**: Parsed via `Decimal` (stored as `Numeric(18, 4)`); must be strictly positive (`> 0`).
- **`transaction_time`**: ISO-8601 timestamp (supports `Z` UTC suffix or explicit offset).
- **`currency` / `transaction_type` / `channel` / `status`**: Required strings (normalized to uppercase, e.g. `INR`, `WIRE`, `TRANSFER`, `RTGS`, `NEFT`, `SWIFT`, `ONLINE`, `COMPLETED`).

Sample datasets are included in [`datasets/tracex_demo_dataset.csv`](datasets/tracex_demo_dataset.csv) and [`datasets/synthetic_transactions.csv`](datasets/synthetic_transactions.csv).

---

## Live Demonstration Guide

1. Start the FastAPI backend (`uvicorn app.main:app --reload --port 8000`) and Vite frontend (`npm run dev`).
2. Open `http://localhost:5173` and sign in using the credentials printed by `python scripts/seed.py`.
3. Navigate to **Data Import** (`/import`) and click **Generate Synthetic Demo Data** (or upload a CSV).
4. Review the import and analysis summary (accounts identified, graph nodes/edges, detected patterns).
5. Click **View Transaction Graph** to open **Graph Explorer** (`/network`).
6. Use the **Suspicious Pattern** dropdown (e.g., *Circular transactions* or *Rapid fund movement*) to highlight matching nodes and edges.
7. Click any account node to inspect its risk score, incoming/outgoing totals, connected accounts, and alerts.
8. Open **Risk Analytics** (`/risk-analytics`) to review pattern frequencies and top investigation candidates.
9. Open **Suspicious Alerts** (`/alerts`), inspect supporting transaction references or run a **What-If** simulation, and click **Open Case**.
10. Open **AI Copilot** (`/copilot`) to query verified evidence for the flagged account or case, and export a **PDF Report** from **Investigations**.

---

## API Documentation

Interactive OpenAPI documentation is served at `/docs` (Swagger UI) and `/redoc`.

| Method | Endpoint | Purpose | Auth |
| :--- | :--- | :--- | :--- |
| `GET` | `/health`, `/api/health` | Backend & Neon PostgreSQL health check | Public |
| `POST` | `/api/auth/login` | Authenticate and issue JWT bearer token | Public |
| `POST` | `/api/auth/logout` | Record logout audit event | JWT |
| `GET` | `/api/auth/me` | Get current authenticated user | JWT |
| `GET` | `/api/auth/users` | List users | `ADMIN` |
| `POST` | `/api/auth/users` | Provision new user | `ADMIN` |
| `PATCH` | `/api/auth/users/{user_id}` | Update user role or active status | `ADMIN` |
| `GET` | `/api/dashboard/summary` | KPI totals, volume time-series, recent alerts & cases | `ADMIN` / `INVESTIGATOR` |
| `GET` | `/api/dashboard/risk-distribution` | Severity, pattern, and account risk tier counts | `ADMIN` / `INVESTIGATOR` |
| `POST` | `/api/transactions/import` | Upload & validate CSV + run automatic AML analysis | `ADMIN` / `INVESTIGATOR` |
| `POST` | `/api/transactions/generate-synthetic` | Seed ~30 accounts & ~150 synthetic txs + run analysis | `ADMIN` / `INVESTIGATOR` |
| `GET` | `/api/transactions/demo-csv` | Download `tracex_demo_dataset.csv` | `ADMIN` / `INVESTIGATOR` |
| `GET` | `/api/transactions` | Search, filter, sort, paginate active transactions | `ADMIN` / `INVESTIGATOR` |
| `GET` | `/api/transactions/{transaction_id}` | Fetch single active transaction | `ADMIN` / `INVESTIGATOR` |
| `DELETE` | `/api/v1/transactions/{transaction_id}` | Soft-delete transaction (blocks `409` if evidence-linked) | `ADMIN` / `INVESTIGATOR` |
| `POST` | `/api/v1/transactions/bulk-delete` | Bulk soft-delete (`selected_ids`, `all_matching`, `all_active`) | `ADMIN` / `INVESTIGATOR` |
| `GET` | `/api/accounts` | List/search accounts with risk scores | `ADMIN` / `INVESTIGATOR` |
| `GET` | `/api/accounts/{account_id}` | Account intelligence, totals, alerts, timeline | `ADMIN` / `INVESTIGATOR` |
| `GET` | `/api/accounts/{account_id}/network` | Ego-centric k-hop subgraph & shared counterparties | `ADMIN` / `INVESTIGATOR` |
| `GET` | `/api/graph/network` | Full active transaction graph + pattern groupings | `ADMIN` / `INVESTIGATOR` |
| `GET` | `/api/graph/shortest-path` | Directed shortest path between two accounts | `ADMIN` / `INVESTIGATOR` |
| `POST` | `/api/detection/run` | Manually execute full graph + ML detection pipeline | `ADMIN` / `INVESTIGATOR` |
| `POST` | `/api/detection/what-if` | Analytical-only simulation excluding selected txs | `ADMIN` / `INVESTIGATOR` |
| `GET` | `/api/alerts` | List/filter explainable alerts | `ADMIN` / `INVESTIGATOR` |
| `GET` | `/api/alerts/{alert_id}` | Fetch single alert | `ADMIN` / `INVESTIGATOR` |
| `PATCH` | `/api/alerts/{alert_id}` | Update alert triage status | `ADMIN` / `INVESTIGATOR` |
| `POST` | `/api/investigations` | Create investigation case & link alert evidence | `ADMIN` / `INVESTIGATOR` |
| `GET` | `/api/investigations` | List/filter investigation cases | `ADMIN` / `INVESTIGATOR` |
| `GET` | `/api/investigations/{case_id}` | Fetch case with linked evidence & notes | `ADMIN` / `INVESTIGATOR` |
| `PATCH` | `/api/investigations/{case_id}` | Update case status, priority, assignee, or evidence | `ADMIN` / `INVESTIGATOR` |
| `POST` | `/api/investigations/{case_id}/notes` | Add investigator note to case | `ADMIN` / `INVESTIGATOR` |
| `POST` | `/api/copilot/chat` | Query Gemini AI Copilot with verified context | `ADMIN` / `INVESTIGATOR` |
| `GET` | `/api/reports/investigations/{case_id}/pdf` | Download ReportLab PDF case dossier | `ADMIN` / `INVESTIGATOR` |
| `GET` | `/api/audit-logs` | Paginated system audit trail | `ADMIN` |

---

## Security and Responsible AI

- **Authentication & Password Security**: Stateless JWT authentication (`PyJWT`) and Argon2 password hashing (`pwdlib`).
- **Role-Based Access Control**: `ADMIN` and `INVESTIGATOR` permissions enforced on FastAPI routes via `Depends(...)` (`audit-logs` and `users` restricted to `ADMIN`).
- **Decimal-Safe Monetary Storage**: All currency amounts use `Numeric(18, 4)` and Python `Decimal`, avoiding floating-point rounding drift.
- **Evidence Preservation & Soft Deletion**: Deleting transactions sets `deleted_at` and `deleted_by` rather than purging rows, and any transaction referenced in `InvestigationEvidence` is protected with `409 Conflict`.
- **Audit Logging**: Logins, CSV imports, detection runs, What-If simulations, deletions, case updates, and PDF exports are recorded in `audit_logs`.
- **AI Guardrails**: The Gemini Copilot receives only verified database context, instructs the model never to fabricate records or declare guilt, and explicitly reports when evidence is insufficient.

---

## Testing and Evaluation

### Running Automated Tests & Build Checks

```powershell
# Backend test suite (SQLite in-memory fixture)
cd tracex\backend
.\.venv\Scripts\pytest.exe -v tests

# Frontend TypeScript check & production build
cd ..\frontend
npm run build
```

### Verified Checks

- **Backend `pytest` suite**: **13 passed** across 6 test modules:
  - `test_auth_and_rbac.py`: Login, `/me`, and `ADMIN` vs `INVESTIGATOR` RBAC
  - `test_ingestion.py`: CSV validation, decimal parsing, and duplicate skipping
  - `test_detection_and_scoring.py`: Multi-pattern detection, evidence references, and non-mutating What-If simulation
  - `test_investigations_and_reports.py`: Case lifecycle, notes, and ReportLab PDF generation
  - `test_transaction_deletion.py`: Single & bulk soft deletion (`selected_ids`, `all_matching`, `all_active`), `409` evidence protection, `401` expired JWT, and `AuditLog` integrity
  - `test_live_demo_pipeline.py`: 1-tx and 3-tx CSV graph rendering, ML small-dataset skip warning, 150-tx synthetic generation, and demo CSV download
- **Frontend build**: `tsc && vite build` passes with zero TypeScript errors.

---

## Innovation and Impact

- **Relationship-First Intelligence**: Shifts AML triage from isolated transaction alerts to interactive multi-hop network exploration.
- **Hybrid Graph + ML Architecture**: Pairs deterministic structural rules (cycles, layering, rapid pass-through, fan-in/fan-out) with unsupervised Isolation Forest anomaly detection.
- **Explainability by Design**: Every finding surfaces supporting transaction IDs, thresholds, algorithm versions, missing information, and plausible legitimate explanations.
- **Safe Analytical Exploration**: What-If simulation lets analysts test hypotheses on an isolated graph copy without altering persisted evidence.

---

## Future Roadmap

*(Planned enhancements beyond the current hackathon prototype)*

- Real-time transaction streaming ingestion (Kafka / webhook consumers)
- Graph Neural Networks (GNNs) for learned structural risk embeddings
- Louvain / Leiden community detection for entity cluster discovery
- Temporal graph learning over sliding multi-month behavioural baselines
- Cross-institution privacy-preserving relationship analysis
- Investigator feedback loop to calibrate detector thresholds and weights
- Distributed graph processing for multi-million-edge ledgers

---

## Team and Hackathon

- **Event**: Horizon 2.0 Hackathon
- **Domain**: FinTech — Financial Crime Detection & Graph Analytics
- **Problem Statement**: PS05 — Anti-Money-Laundering Investigation Tool
- **Team Name**: *[Add Team Name]*

| Team Member | Role / Contributions | GitHub Profile |
| :--- | :--- | :--- |
| *[Member 1]* | *[Backend / Graph & AML Engine]* | *[https://github.com/username]* |
| *[Member 2]* | *[Frontend / Cytoscape & UI/UX]* | *[https://github.com/username]* |
| *[Member 3]* | *[ML / AI Copilot & Testing]* | *[https://github.com/username]* |

---

## License and Disclaimer

- **License**: No license file is currently assigned in this repository.
- **Disclaimer**: TraceX is a **hackathon prototype** built for educational, research, and demonstration purposes. It is not a certified regulatory AML compliance system. All synthetic demo datasets represent fictional entities, and any flagged transactions or risk scores require qualified human investigation.

---

<div align="center">

**TraceX — Follow the Money. Uncover the Network.**

*Built for financial transparency, explainable intelligence and smarter investigations.*

</div>
