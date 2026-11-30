# azure-static-website-deployment

[![CI](https://github.com/YassineOuri/azure-static-website-deployment/actions/workflows/main.yml/badge.svg?branch=master)](https://github.com/YassineOuri/azure-static-website-deployment/actions/workflows/main.yml)

**Live site:** <https://STORAGE_ACCOUNT_NAME.z28.web.core.windows.net/>

A personal portfolio site built with **Vue 3 + Vite**, hosted as a **static website on Azure Blob Storage**, with a serverless API on **Azure Functions** backed by **Azure Cosmos DB**. The API powers a unique-visitor counter and the skills list shown on the page.

All infrastructure (storage, Cosmos DB, Function App, monitoring, RBAC) is defined in **Bicep** and deployed via **GitHub Actions** using OpenID Connect — no long-lived Azure credentials stored in GitHub, and no keys or connection strings used by the API.

---

## Table of contents

- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Local development](#local-development)
- [End-to-end tests](#end-to-end-tests)
- [Data model & seeding](#data-model--seeding)
- [Infrastructure (Bicep)](#infrastructure-bicep)
- [CI/CD pipeline](#cicd-pipeline)
- [Azure setup](#azure-setup)
- [API reference](#api-reference)
- [Known limitations / TODO](#known-limitations--todo)

---

## Architecture

```
                    ┌───────────────────────────────┐
  Browser ────────▶ │ Azure Storage – static website│   ($web container, index.html)
     │              └───────────────────────────────┘
     │  POST /api/visits, GET /api/visits, GET /api/skills
     │  (CORS: static site origin only)
     ▼
  ┌──────────────────────────────┐   user-assigned MI    ┌──────────────────────────┐
  │ Azure Function App (Node 22) │ ────────────────────▶ │ Azure Cosmos DB (NoSQL)  │
  │ Flex Consumption (FC1)       │   (Entra ID / RBAC)   │ portfolio_db             │
  └──────────────────────────────┘                       │  ├─ visitors             │
          │                                              │  └─ skills               │
          ├── Application Insights + Log Analytics       └──────────────────────────┘
          └── Deployment package in a blob container (same storage account)
```

On page load, the Vue app:

1. Reads (or generates with `crypto.randomUUID()`) a `visitor_id` stored in `localStorage`.
2. `POST /api/visits` with that ID — the API creates a visitor document, or updates its `last_visit` if it already exists.
3. `GET /api/visits` — returns the number of unique visitors, displayed in the hero section.
4. `GET /api/skills` — returns skills grouped by category, displayed in the skills panel.

The Function App authenticates to Cosmos DB with `DefaultAzureCredential` (its user-assigned managed identity in Azure, your developer login locally).

## Tech stack

| Layer      | Technology                                                              |
| ---------- | ----------------------------------------------------------------------- |
| Frontend   | Vue 3 (`<script setup>`), Vite                                          |
| Hosting    | Azure Storage static website (StorageV2, Standard_LRS)                  |
| API        | Azure Functions v4 programming model, Node.js 22, Flex Consumption      |
| Database   | Azure Cosmos DB for NoSQL (free tier) via `@azure/cosmos`               |
| Auth       | Microsoft Entra ID — user-assigned managed identity, `@azure/identity`  |
| Monitoring | Application Insights + Log Analytics workspace                          |
| Seeding    | Python (`azure-cosmos`, `azure-identity`)                               |
| IaC        | Bicep                                                                   |
| CI/CD      | GitHub Actions with Azure OIDC login                                    |
| Testing    | Cypress (end-to-end, API mocked with `cy.intercept`)                    |

## Project structure

```
.
├── .github/workflows/main.yml   # CI/CD: build → test → deploy
├── api/                         # Azure Functions backend
│   ├── index.js                 # HTTP functions: visits, skills
│   ├── host.json
│   ├── local.settings.json      # Local-only settings (gitignored)
│   └── package.json
├── client/                      # Vue 3 frontend
│   ├── public/404.html          # Copied as-is to dist/, served for unknown paths
│   ├── src/
│   │   ├── App.vue              # Portfolio page, visitor tracking, skills fetch
│   │   ├── main.js
│   │   └── style.css
│   ├── cypress/e2e/home.cy.js   # E2E tests for the homepage
│   ├── cypress.config.js
│   ├── index.html               # Vite entry point
│   ├── vite.config.js           # base: './' so assets resolve from blob storage
│   └── package.json
├── infra/
│   ├── main.bicep               # Orchestrates the modules below
│   ├── storage_account.bicep    # Storage account + static website
│   ├── database.bicep           # Cosmos DB account, database, containers
│   └── functions.bicep          # Function App, plan, identity, RBAC, App Insights
├── seeders/
│   └── seed_skills.py           # Syncs the skills list into Cosmos DB
└── .vscode/                     # Functions extension tasks & debug config
```

## Prerequisites

- [Node.js](https://nodejs.org/) 20+ (CI builds the frontend with Node 20; the Function App runs on Node 22)
- [Azure CLI](https://learn.microsoft.com/cli/azure/install-azure-cli) with Bicep (`az bicep install`)
- [Azure Functions Core Tools v4](https://learn.microsoft.com/azure/azure-functions/functions-run-local) (to run the API locally)
- Python 3 (to run the seeder locally)
- An Azure subscription

## Local development

### Frontend

```bash
cd client
npm install
npm run dev        # http://localhost:5173
npm run build      # production build into client/dist/
npm run preview    # serve the production build locally
```

> The API base URL is hard-coded in `client/src/App.vue` (`API_BASE`). Point it to `http://localhost:7071/api` when testing against a local Functions host.

### API (Azure Functions)

The API needs the Cosmos DB endpoint. Add it to `api/local.settings.json`:

```json
{
  "IsEncrypted": false,
  "Values": {
    "FUNCTIONS_WORKER_RUNTIME": "node",
    "AzureWebJobsStorage": "UseDevelopmentStorage=true",
    "COSMOS_DB_ENDPOINT": "https://cosmos-<token>.documents.azure.com:443/"
  }
}
```

Then:

```bash
az login
cd api
npm install
func start         # http://localhost:7071/api/visits, /api/skills
```

Or in VS Code, run the **`func: host start`** task (installs dependencies first).

Locally, `DefaultAzureCredential` uses your Azure CLI / VS Code login, so your account needs a Cosmos DB data-plane role (e.g. *Cosmos DB Built-in Data Contributor*) on the account — see [Azure setup](#3-cosmos-db-data-access).

## End-to-end tests

Cypress tests live in `client/cypress/e2e/home.cy.js`. The API is mocked with `cy.intercept`, so no backend is needed. They check that:

- the homepage renders the owner's name;
- a `POST /api/visits` is sent on page load;
- the visitor count is fetched and displayed, with thousands separators (`12,500`);
- an API error shows `—` instead of a count.

```bash
cd client
npm run dev        # terminal 1
npm run cy:run     # terminal 2 – headless run
npm run cy:open    # or open the interactive Cypress runner
```

## Data model & seeding

Database `portfolio_db` holds two containers (both created by `infra/database.bicep`):

| Container  | Partition key  | Document shape                                                                          |
| ---------- | -------------- | --------------------------------------------------------------------------------------- |
| `visitors` | `/visitor_id`  | `{ id, visitor_id, first_visit, last_visit }` — `id` = `visitor_id` (UUID from browser) |
| `skills`   | `/group`       | `{ id, skill_id, label, group }` — `id` = `skill_id`                                    |

`seeders/seed_skills.py` makes the `skills` container match its `SKILLS` list exactly: it upserts every listed skill, then deletes any document that is not in the list. It compares `(id, group)` pairs, so a skill moved to another group leaves no stale copy behind. It runs on every deployment; to change the skills shown on the site, edit that list and push.

As safeguards, it refuses to run when the list is empty (which would delete everything) or contains duplicate `skill_id` values.

Run it manually with:

```bash
pip install azure-cosmos azure-identity
COSMOS_DB_ENDPOINT="https://cosmos-<token>.documents.azure.com:443/" python seeders/seed_skills.py
```

## Infrastructure (Bicep)

`infra/main.bicep` deploys three modules and wires their outputs together.

### `storage_account.bicep`

- **Storage account** `stweb<uniqueString>` — StorageV2, Standard_LRS, HTTPS only, TLS 1.2.
- **Static website** enabled on the blob service (`index.html`, `404.html`).

### `database.bicep`

- **Cosmos DB account** `cosmos-<token>` — NoSQL API, **free tier**, single region, bounded staleness consistency.
- Database `portfolio_db` with the `visitors` and `skills` containers.

### `functions.bicep`

- **Flex Consumption plan** (`FC1`, Linux) and **Function App** `func-<token>` running Node 22, HTTPS only, TLS 1.2.
- **User-assigned managed identity** `uai-data-owner-<token>` with:
  - Storage Blob Data Owner / Contributor, Queue and Table Data Contributor on the storage account;
  - *Monitoring Metrics Publisher* on Application Insights;
  - *Cosmos DB Built-in Data Contributor* (data-plane role) on the Cosmos DB account.
- **Application Insights** (local auth disabled) backed by a **Log Analytics** workspace (30-day retention).
- A blob container for the Function App deployment package, accessed via the managed identity.
- **CORS** restricted to the static website origin (and the Azure portal).
- App settings: `AzureWebJobsStorage__*` (identity-based), `AZURE_CLIENT_ID`, `COSMOS_DB_ENDPOINT`.

**Outputs of `main.bicep`:** `storageAccountName`, `websiteUrl`, `functionAppEndpoint`, `functionAppName`, `cosmosEndpoint`, `cosmosDBName`.

### Deploying manually

```bash
az login
az group create --name static_web_storage_group --location francecentral
az deployment group create \
  --resource-group static_web_storage_group \
  --template-file infra/main.bicep
```

## CI/CD pipeline

`.github/workflows/main.yml` runs on every push to `master`:

| Job      | Steps                                                                                                                                                                                            |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `build`  | `npm ci` → `npm run build` in `client/` → upload `client/dist/` as an artifact                                                                                                                   |
| `test`   | Starts the Vite dev server and runs the Cypress E2E tests                                                                                                                                        |
| `deploy` | Azure OIDC login → create resource group if missing → deploy `main.bicep` → install API prod deps → deploy `api/` to the Function App → grant the CI identity a Cosmos DB role (if missing) → sync skills into Cosmos DB → upload `dist/` to `$web` → logout |

Environment variables used by the workflow:

| Name          | Value                      |
| ------------- | -------------------------- |
| `RG_NAME`     | `static_web_storage_group` |
| `RG_LOCATION` | `francecentral`            |

## Azure setup

### 1. GitHub OIDC federation

Create an Entra ID app registration (or user-assigned identity) with a **federated credential** for this repository's `master` branch, then add these **repository secrets**:

| Secret                  | Description                       |
| ----------------------- | --------------------------------- |
| `AZURE_CLIENT_ID`       | Client ID of the app registration |
| `AZURE_TENANT_ID`       | Entra ID tenant ID                |
| `AZURE_SUBSCRIPTION_ID` | Target subscription ID            |

### 2. Control-plane permissions for the CI identity

The CI identity must be able to create resource groups, deploy resources **and create role assignments** (e.g. *Owner*, or *Contributor* + *Role Based Access Control Administrator*), because `functions.bicep` assigns RBAC roles. The blob upload step uses `--auth-mode key`, so it also needs to list storage account keys (covered by *Contributor*).

### 3. Cosmos DB data access

Cosmos DB data-plane roles are separate from Azure RBAC, and three identities need one:

| Identity             | Role granted by                                             | Scope                            |
| -------------------- | ----------------------------------------------------------- | -------------------------------- |
| Function App (MI)    | `functions.bicep`                                           | whole account                    |
| CI identity (seeder) | the workflow's *Grant role to GitHub Actions identity* step | `/dbs/portfolio_db/colls/skills` |
| You (local dev)      | you, manually                                               | your choice                      |

The workflow step looks up the CI identity's object ID with `az ad sp show`, which reads Microsoft Entra ID. If the CI identity has no permission to read directory objects, that step fails; in that case, pass the object ID another way (for example as a repository secret) or assign the role once by hand.

For local development, grant your own account the *Cosmos DB Built-in Data Contributor* role:

```bash
az cosmosdb sql role assignment create \
  --account-name cosmos-<token> \
  --resource-group static_web_storage_group \
  --role-definition-id 00000000-0000-0000-0000-000000000002 \
  --principal-id $(az ad signed-in-user show --query id -o tsv) \
  --scope "/"
```

## API reference

Base URL: `https://<functionAppName>.azurewebsites.net/api`

### `POST /visits`

Registers a visitor, or updates `last_visit` for a returning one.

Request body:

```json
{ "visitor_id": "550e8400-e29b-41d4-a716-446655440000" }
```

| Status | Body                                                              |
| ------ | ----------------------------------------------------------------- |
| `200`  | `{ "visitor_id": "...", "message": "Visitor updated successfully" }` |
| `400`  | `{ "error": "Invalid visitor_id" }` — missing or not a UUID       |
| `500`  | `{ "error": "Something went wrong" }`                             |

### `GET /visits`

Returns the number of unique visitors.

```json
{ "total_visitors": 150 }
```

### `GET /skills`

Returns skills grouped by category. Cached for 5 minutes (`Cache-Control: public, max-age=300`).

```json
{
  "skill_groups": [
    { "label": "Frontend", "items": ["Vue", "JavaScript", "Vite", "CSS"] },
    { "label": "Cloud", "items": ["Azure", "Blob Storage", "Managed Identity", "Bicep"] }
  ]
}
```

## Known limitations / TODO

- The API base URL is hard-coded in `client/src/App.vue`; consider a Vite env variable (`VITE_API_URL`).
- Skill group order from `GET /skills` is not guaranteed; there is no explicit sort field.
- Cypress tests do not cover the skills section.
- `GET /visits` runs a cross-partition `COUNT` on every call; fine at portfolio scale, but a cached counter would scale better.
