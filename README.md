<div align="center">
  <h1>🛒 Merki</h1>
  <p><strong>Supermarket cart calculator for Venezuela — dual currency, smart budgets, and receipt OCR</strong></p>
  <p>
    <img src="https://img.shields.io/badge/Go-1.25-00ADD8?style=flat-square&logo=go" alt="Go 1.25">
    <img src="https://img.shields.io/badge/Expo-55-000020?style=flat-square&logo=expo" alt="Expo SDK 55">
    <img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="License MIT">
    <img src="https://img.shields.io/badge/PRs-welcome-brightgreen?style=flat-square" alt="PRs welcome">
  </p>
  <br>
</div>

---

## ✨ Features

- 🏪 **Multi‑supermarket support** — Choose from 11 major chains (Central Madeirense, Excelsior Gama, Unicasa, Farmatodo, and more) or add a custom market.
- 💵 **Dual‑currency budgets** — Set your budget in Bolívares or USD; the other converts automatically at the official BCV rate.
- 📸 **Receipt OCR** — Snap a photo of any price tag or receipt; ML Kit extracts the price and product name on‑device.
- 📊 **Budget tracking** — See real‑time estimates of your cart total versus your budget, with visual usage bars.
- 🏦 **Premium** — Pay via Venezuelan bank transfer (Pago Móvil) for an ad-free experience plus access to future features. All core features are free for every user.
- 🔐 **Secure auth** — Email/password, Google OAuth, or anonymous guest access via better-auth.
- 📱 **iOS + Android** — Built with Expo, runs natively on both platforms.

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────┐
│                     Mobile (Expo)                        │
│  ┌───────────┐  ┌──────────┐  ┌──────────────────────┐ │
│  │ Expo Router│  │  Zustand │  │ API Client (fetch)   │ │
│  │ (tabs,     │  │ (auth,   │  │ + SQLite + sync queue│ │
│  │  modals)   │  │  cart,   │  │   (offline-first)    │ │
│  │           │  │  bcv)    │  │ + ML Kit OCR         │ │
│  └───────────┘  └──────────┘  └──────────┬───────────┘ │
└──────────────────────────────────────────┼─────────────┘
                                           │ Bearer token
                                           │ + X-User-ID
┌──────────────────────────────────────────┼─────────────┐
│              Auth Server (Hono)           │             │
│  ┌─────────────────────┐    ┌────────────▼──────────┐ │
│  │  better-auth         │    │  POST /api/auth/      │ │
│  │  (register, login,  │    │  validate-session     │ │
│  │   OAuth, sessions)  │    │  update-premium       │ │
│  └──────────┬──────────┘    └───────────────────────┘ │
└─────────────┼──────────────────────────────────────────┘
              │
┌─────────────┼──────────────────────────────────────────┐
│             │        Backend (Go / Gin)                 │
│  ┌──────────▼──────────────────────────────────────┐  │
│  │            Auth Middleware                       │  │
│  │  (validates token via auth-server,               │  │
│  │   auto-creates app user)                         │  │
│  └───────────────────────┬──────────────────────────┘  │
│                          │                              │
│     ┌────────────────────┼────────────────────┐        │
│     │                    │                    │        │
│  ┌──▼───┐          ┌────▼───┐          ┌────▼───┐   │
│  │Cart  │          │Payment │          │  BCV   │   │
│  │Handler│         │Handler │          │ Handler│   │
│  └──┬───┘          └────┬───┘          └────┬───┘   │
│     │                   │                   │        │
│  ┌──▼───┐          ┌────▼───┐          ┌────▼───┐   │
│  │Cart  │          │Payment │          │  BCV   │   │
│  │Service│         │Service │          │ Service │   │
│  └──┬───┘          └────┬───┘          └────┬───┘   │
│     │                   │                   │        │
│  ┌──▼──────────────┐    │              ┌────▼──────┐│
│  │  Repository     │◄───┘              │  goquery  ││
│  │  (GORM + PG)    │                   │  Scraper  ││
│  └─────────────────┘                   │  + Cron   ││
│                                        └───────────┘│
└──────────────────────────────────────────────────────┘
```

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| **Backend** | Go 1.25, Gin, GORM, PostgreSQL 15, Redis 7 |
| **Scraping** | `net/http` + `PuerkitoBio/goquery` (BCV official rates, 04:00 VET cron) |
| **Email** | Resend (HTML templates) |
| **Auth** | better-auth + Hono (standalone server) |
| **Mobile** | Expo SDK 55, TypeScript, Expo Router, SQLite (offline-first) |
| **State** | Zustand |
| **Styling (mobile)** | React Native `StyleSheet` + shared tokens (`mobile/styles/`) |
| **Web** | React 19 + Vite 5 (landing page + admin SPA) |
| **OCR** | ML Kit Text Recognition (on‑device) |
| **Ads (free tier)** | Unity LevelPlay mediation |
| **Infra** | Docker Compose on a Lightsail VPS behind Caddy (deployed via GitHub Actions) |

---

## 🚀 Quick Start

### Prerequisites

- Go 1.25+
- Node.js 22+
- Docker & docker-compose
- Expo CLI (`npm install -g expo-cli`)

### 1. Start infrastructure

```bash
make docker-up
```

This starts PostgreSQL, Redis, MinIO (S3 mock), and the auth server.

### 2. Run database migrations

```bash
make migrate-up
```

### 3. Start the backend

```bash
make run
```

The Go server starts on `http://localhost:8080`.

### 4. Start the mobile app

```bash
cd mobile
npm install
npx expo run:ios    # or run:android
```

---

## 📁 Project Structure

```
merki/
├── cmd/server/              # Go backend entry point
├── internal/
│   ├── cron/                # BCV rate scraper (background job)
│   └── server/
│       ├── dto/             # Request/response DTOs
│       ├── email/           # Resend email service + templates
│       ├── handlers/        # Gin HTTP handlers
│       ├── middleware/      # Auth middleware
│       ├── models/          # GORM models
│       ├── repository/      # Data access layer
│       ├── services/        # Business logic
│       └── routes.go        # Route registration
├── pkg/
│   ├── database/            # PostgreSQL + Redis connections, migrations
│   ├── logger/              # Zap logger
│   ├── models/              # BaseModel (UUID, timestamps, soft-delete)
│   └── utils/               # HTTP helpers
├── auth-server/             # Hono + better-auth (standalone)
├── mobile/                  # Expo / React Native app
│   ├── app/                 # Expo Router (file-based routing)
│   ├── components/          # UI components by domain
│   ├── store/               # Zustand stores
│   ├── services/            # API client + feature services
│   ├── lib/local/           # SQLite database, sync queue, local repositories
│   ├── styles/              # Design tokens (theme.ts) + StyleSheet factories
│   └── utils/               # Currency, validation, formatting
├── web/                     # React 19 + Vite 5 landing page & admin SPA
├── docs/
│   └── openapi.yaml         # OpenAPI 3.0 spec
├── docker-compose.yml       # Local dev environment
├── docker-compose.prod.yml  # Production stack (Caddy, server, auth-server, web, PG, Redis)
├── Caddyfile                # Production reverse proxy / domain routing
└── Makefile                 # build, test, run, migrate
```

---

## 🧪 Scripts

| Command | Description |
|---------|-------------|
| `make build` | Build the Go backend binary |
| `make run` | Start the backend server |
| `make vet` | Run `go vet ./...` |
| `make lint` | Run `golangci-lint` (v2) |
| `make test` | Run all Go unit tests |
| `make test-race` | Run Go unit tests with race detector |
| `make test-integration` | Run Postgres 15 + Redis 7 integration tests (`-tags=integration -race`) |
| `make docker-up` | Start all services (PostgreSQL, Redis, MinIO, auth-server) |
| `make docker-down` | Stop all services |
| `make migrate-up` | Apply database migrations |
| `make migrate-down` | Rollback database migrations |

Per-app checks (run inside each directory):

| App | Lint | Typecheck | Test |
|-----|------|-----------|------|
| `auth-server/` | `npm run lint` (ESLint) | `npm run typecheck` | `npm test` (Vitest) |
| `web/` | `npm run lint` (ESLint) | `npm run build` (`tsc -b` + Vite) | `npm test` (Vitest + React Testing Library) |
| `mobile/` | `npm run lint` (ESLint) | `npm run type-check` | `npm test` (Jest + jest-expo + React Native Testing Library) |

All three Node apps also provide `npm run test:coverage`.

---

## 🤝 Contributing

1. Fork the repository.
2. Create a feature branch (`git checkout -b feat/amazing-feature`).
3. Commit your changes (`git commit -m 'Add amazing feature'`).
4. Push to the branch (`git push origin feat/amazing-feature`).
5. Open a Pull Request.

Please ensure your code passes `make lint` and `make test` (plus the per-app lint/typecheck/test commands for any Node app you touched) before submitting.

---

## 📄 License

Distributed under the MIT License. See `LICENSE` for more information.

---

<div align="center">
  <sub>Built with ❤️ for Venezuela</sub>
</div>
