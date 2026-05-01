# Expense Management System

Monorepo: **React (Vite + TypeScript)** frontend and **Node.js (Express)** backend with MongoDB, Firebase Auth, and Firestore rules in-repo.

**Repository:** [github.com/TheSamarthMehta/Expense-Management-System](https://github.com/TheSamarthMehta/Expense-Management-System)

## Preview

Sign-in experience and product overview (captured from the Vite dev server at `/login`):

![Expense Management System — sign in and landing overview](./docs/app-screenshot.png)

## Prerequisites

- Node.js 20+
- MongoDB URI and Firebase project (see each app’s environment variables)

## Quick start

### Backend (`backend/`)

```bash
cd backend
# Add a local .env with your MongoDB URI, JWT secret, Firebase keys, etc.
npm install
npm start
```

Run tests:

```bash
npm test
```

### Frontend (`frontend/`)

```bash
cd frontend
# Add a local .env with your API base URL and Firebase web config
npm install
npm run dev
```

Production build:

```bash
npm run build
```

## Layout

| Path        | Role                          |
|------------|---------------------------------|
| `frontend/` | Vite SPA, shadcn-style UI       |
| `backend/`  | REST API, sockets, jobs       |
| `firebase.json`, `firestore.rules` | Firebase / Firestore config |

## Secrets (do not commit)

Keep `.env`, `backend/firebase-service-account.json`, and upload directories out of git. They are listed in `.gitignore`.
