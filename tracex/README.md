# TraceX — Intelligent Anti-Money-Laundering Investigation Platform

TraceX is a full-stack AML investigation platform built with **React + TypeScript + Cytoscape.js + Apache ECharts** on the frontend and **FastAPI + SQLAlchemy 2.x + NetworkX + Scikit-learn + ReportLab + Gemini API** on the backend, persisted in **Neon Serverless PostgreSQL**.

> **Disclaimer**: TraceX is a hackathon prototype using synthetic demonstration data. Risk scores and anomaly indicators highlight investigation candidates for human review and do not constitute regulatory findings or proof of financial crime.

## Architecture

```
tracex/
├── frontend/          # React + TypeScript + Vite + Tailwind + Cytoscape.js + ECharts
├── backend/           # FastAPI + SQLAlchemy 2.x + Alembic + NetworkX + Scikit-learn + Gemini
├── datasets/          # Synthetic demonstration CSV datasets
├── docs/              # Architecture & evaluation documentation
└── README.md
```

## Quick Start (Windows PowerShell)

### 1. Backend Setup

```powershell
cd tracex\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `tracex\backend\.env` with your Neon PostgreSQL `DATABASE_URL`, `JWT_SECRET_KEY`, and `GEMINI_API_KEY`.

Run Alembic migrations and seed demo users + synthetic data:

```powershell
alembic upgrade head
$env:SEED_ADMIN_PASSWORD = "ChooseAStrongPassword!"
$env:SEED_INVESTIGATOR_PASSWORD = "ChooseAnotherStrongPassword!"
python scripts\seed.py
```

Start the FastAPI server (Swagger docs at `http://localhost:8000/docs`):

```powershell
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend Setup

```powershell
cd tracex\frontend
Copy-Item .env.example .env
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

### 3. Running Automated Tests

```powershell
cd tracex\backend
.\.venv\Scripts\pytest.exe -v
```

## Deployment
- **Database**: Neon Serverless PostgreSQL (`sslmode=require`)
- **Backend**: Render Web Service (`uvicorn app.main:app --host 0.0.0.0 --port $PORT`)
- **Frontend**: Vercel (`npm run build`, output `dist/`)
