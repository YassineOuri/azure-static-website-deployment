# azure-static-website-deployment

[![CI](https://github.com/YassineOuri/azure-static-website-deployment/actions/workflows/main.yml/badge.svg?branch=master)](https://github.com/YassineOuri/azure-static-website-deployment/actions/workflows/main.yml)

A personal portfolio site built with **Vue 3 + Vite**, hosted as a **static website on Azure Blob Storage**, with a serverless API on **Azure Functions** backed by **Azure Cosmos DB**. The API powers a unique-visitor counter and the skills and projects shown on the page.

All infrastructure (storage, Cosmos DB, Function App, monitoring, RBAC) is defined in **Bicep** and deployed via **GitHub Actions** using OpenID Connect. The deployment is **keyless**: no credentials stored in GitHub (the repository secrets are identifiers only), key auth disabled on Cosmos DB and Application Insights, and every service-to-service call authenticated with Microsoft Entra ID (see [Keyless by design](#keyless-by-design)).

---

## Table of contents

- [Architecture](#architecture)
- [Keyless by design](#keyless-by-design)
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

<img width="1407" height="818" alt="Static Website and API Storage Architecture on Azure" src="https://github.com/user-attachments/assets/45a28592-7fa3-4328-aa17-444fbfb886d0" />


On page load, the Vue app:

1. `POST /api/visits` with no body. The API identifies the visitor itself, from a salted hash of the client IP and user agent, then creates a visitor document or updates its `last_visit`.
2. `GET /api/visits` — returns the number of unique visitors, displayed in the hero section.
3. `GET /api/skills` — returns skills grouped by category, displayed in the skills panel.
4. `GET /api/projects` — returns the projects, displayed in the projects section.

The Function App authenticates to Cosmos DB with `DefaultAzureCredential` (its user-assigned managed identity in Azure, your developer login locally).

## Keyless by design

No account key, client secret or SAS token is used anywhere. Every connection is authenticated with a Microsoft Entra ID token, and access is granted with role assignments defined in Bicep.

| Connection                          | How it authenticates                                                        | Keys blocked by                              |
| ----------------------------------- | --------------------------------------------------------------------------- | -------------------------------------------- |
| GitHub Actions → Azure              | OIDC federated credential (`azure/login`)                                   | No client secret exists                      |
| CI → Blob Storage (`$web` upload)   | `az storage blob upload-batch --auth-mode login` + *Storage Blob Data Contributor* | —                                     |
| CI → Cosmos DB (content seeder)     | `DefaultAzureCredential` reuses the CLI login + Cosmos DB data role         | `disableLocalAuth: true`                     |
| Function App → Cosmos DB            | User-assigned managed identity + Cosmos DB data role                        | `disableLocalAuth: true`                     |
| Function App → Storage (host, deployment package) | Managed identity (`AzureWebJobsStorage__credential: managedidentity`) | —                                     |
| Function App → Application Insights | Managed identity (`APPLICATIONINSIGHTS_AUTHENTICATION_STRING`, `Authorization=AAD`) | `DisableLocalAuth: true`             |

### Decisions

- **OIDC instead of a client secret.** GitHub requests a short-lived token for each run, and Entra ID only accepts it from this repository's `master` branch (the federated credential). There is no secret to leak or rotate; the `AZURE_*` repository secrets are identifiers, not credentials.
- **Key auth disabled, not just unused.** Cosmos DB (`disableLocalAuth`, `disableKeyBasedMetadataWriteAccess`) and Application Insights (`DisableLocalAuth`) reject key-based requests, so even a leaked key would be useless.
- **Upload with `--auth-mode login`.** With `--auth-mode key`, the CLI silently fetches the storage account key using the CI identity's *Contributor* rights. Using `login` sends the CI identity's token instead, which needs a data-plane role (*Storage Blob Data Contributor*).
- **User-assigned rather than system-assigned managed identity.** The identity and its role assignments exist before the Function App is created (`dependsOn`), so the app has its permissions on first start, with no chicken-and-egg ordering problem.
- **All role assignments in Bicep.** The CI identity's roles (blob upload, Cosmos DB seeding) are declared next to the resources instead of being created by scripts in the workflow, so permissions are reviewable and reproducible.
- **CI principal ID passed as a parameter.** Role assignments need the CI identity's *object ID*, not its client ID. Looking it up during the run (`az ad sp show`) requires Microsoft Graph read permissions that a deployment identity should not need, so the ID is stored once as a repository secret and passed to Bicep through `infra/main.bicepparam`.
- **The browser holds no credential.** Anything shipped to the browser is public, so the API is anonymous by design; CORS only lets the site's origin (and the Azure portal) call it from a browser. The static website endpoint is public too, while blob public access stays disabled (`allowBlobPublicAccess: false`) for every other container.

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
│   ├── index.js                 # HTTP functions: visits, skills, projects
│   ├── host.json
│   ├── local.settings.json      # Local-only settings (gitignored)
│   └── package.json
├── client/                      # Vue 3 frontend
│   ├── public/404.html          # Copied as-is to dist/, served for unknown paths
│   ├── src/
│   │   ├── App.vue              # Portfolio page, visitor tracking, skills/projects fetch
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
│   ├── data/
│   │   ├── skills.json          # Skills shown on the site
│   │   └── projects.json        # Projects shown on the site
│   └── seed_data.py             # Syncs the data files into Cosmos DB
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

The API needs the Cosmos DB endpoint and a salt for visitor hashing. Add them to `api/local.settings.json`:

```json
{
  "IsEncrypted": false,
  "Values": {
    "FUNCTIONS_WORKER_RUNTIME": "node",
    "AzureWebJobsStorage": "UseDevelopmentStorage=true",
    "COSMOS_DB_ENDPOINT": "https://cosmos-<token>.documents.azure.com:443/",
    "VISITOR_HASH_SALT": "any-local-value"
  }
}
```

Then:

```bash
az login
cd api
npm install
func start         # http://localhost:7071/api/visits, /api/skills, /api/projects
```

Or in VS Code, run the **`func: host start`** task (installs dependencies first).

Locally, `DefaultAzureCredential` uses your Azure CLI / VS Code login, so your account needs a Cosmos DB data-plane role (e.g. *Cosmos DB Built-in Data Contributor*) on the account — see [Azure setup](#3-cosmos-db-data-access).

## End-to-end tests

Cypress tests live in `client/cypress/e2e/home.cy.js`. The API is mocked with `cy.intercept`, so no backend is needed. They check that:

- the homepage renders the owner's name;
- a `POST /api/visits` is sent on page load, with no visitor identifier in the body;
- the skills and projects returned by the API are displayed;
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

| Container  | Partition key | Document shape                                                                                  |
| ---------- | ------------- | ----------------------------------------------------------------------------------------------- |
| `visitors` | `/visitor_id` | `{ id, visitor_id, first_visit, last_visit }` — `id` = HMAC-SHA256 of client IP + user agent    |
| `content`  | `/type`       | skill: `{ id, type: "skill", label, group }` · project: `{ id, type: "project", order, title, description, stack, link }` |

**Why one `content` container for skills and projects?** Each container without its own throughput setting gets 400 RU/s, and the free tier covers 1000 RU/s per account. Two containers (800 RU/s) stay free; a third would be billed. Partitioning by `type` keeps each kind of document in its own partition, so every read is a single-partition query.

**Why hash the visitor?** An ID generated in the browser can be replaced by anyone, so a loop of requests with random IDs would inflate the count. The API derives the ID itself: `HMAC-SHA256(VISITOR_HASH_SALT, ip + "|" + user-agent)`. The raw IP is never stored. The salt is an app setting generated by Bicep from the subscription and resource group IDs, so the hashes cannot be matched to IPs without knowing those IDs; it is a pseudonymization measure, not a secret. Trade-offs: people sharing an IP and browser count once, and a visitor whose IP changes counts again.

`seeders/seed_data.py` makes the `content` container match the files in `seeders/data/` exactly: for each type it upserts every item in the file, then deletes documents of that type that are no longer listed. It runs on every deployment; to change the skills or projects shown on the site, edit `skills.json` or `projects.json` and push.

As safeguards, it validates every file before writing anything, and refuses to run when a file is empty (which would delete everything) or contains duplicate `id` values.

Run it manually with:

```bash
pip install azure-cosmos azure-identity
COSMOS_DB_ENDPOINT="https://cosmos-<token>.documents.azure.com:443/" python seeders/seed_data.py
```

## Infrastructure (Bicep)

`infra/main.bicep` deploys three modules and wires their outputs together. Its only parameter, `GHActionsPrincipalID` (object ID of the CI service principal), comes from `infra/main.bicepparam`, which reads it from the environment variable of the same name.

### `storage_account.bicep`

- **Storage account** `stweb<uniqueString>` — StorageV2, Standard_LRS, HTTPS only, TLS 1.2.
- **Static website** enabled on the blob service (`index.html`, `404.html`).
- Blob public access disabled (`allowBlobPublicAccess: false`); the static website endpoint stays public.
- *Storage Blob Data Contributor* for the CI identity, used to upload the frontend, scoped to the storage account.

### `database.bicep`

- **Cosmos DB account** `cosmos-<token>` — NoSQL API, **free tier**, single region, bounded staleness consistency.
- Key auth disabled (`disableLocalAuth: true`, `disableKeyBasedMetadataWriteAccess: true`): Entra ID only.
- Database `portfolio_db` with the `visitors` and `content` containers.
- *Cosmos DB Built-in Data Contributor* (data-plane role) for the CI identity, used by the seeder.

### `functions.bicep`

- **Flex Consumption plan** (`FC1`, Linux) and **Function App** `func-<token>` running Node 22, HTTPS only, TLS 1.2.
- **User-assigned managed identity** `uai-data-owner-<token>` with:
  - Storage Blob Data Owner / Contributor, Queue and Table Data Contributor on the storage account;
  - *Monitoring Metrics Publisher* on Application Insights;
  - *Cosmos DB Built-in Data Contributor* (data-plane role) on the Cosmos DB account.
- **Application Insights** (local auth disabled) backed by a **Log Analytics** workspace (30-day retention).
- A blob container for the Function App deployment package, accessed via the managed identity.
- **CORS** restricted to the static website origin (and the Azure portal).
- App settings: `AzureWebJobsStorage__*` (identity-based), `APPLICATIONINSIGHTS_CONNECTION_STRING` + `APPLICATIONINSIGHTS_AUTHENTICATION_STRING` (Entra ID auth), `AZURE_CLIENT_ID`, `COSMOS_DB_ENDPOINT`, `VISITOR_HASH_SALT` (`uniqueString` of the subscription and resource group, stable across deployments).

**Outputs of `main.bicep`:** `storageAccountName`, `websiteUrl`, `functionAppEndpoint`, `functionAppName`, `cosmosEndpoint`, `cosmosDBName`.

### Deploying manually

```bash
az login
az group create --name static_web_storage_group --location francecentral
export GHActionsPrincipalID=<object-id-of-the-ci-service-principal>
az deployment group create \
  --resource-group static_web_storage_group \
  --parameters infra/main.bicepparam
```

## CI/CD pipeline

`.github/workflows/main.yml` runs on every push to `master`:

<img width="1510" height="969" alt="GitHub Actions → Azure Deployment" src="https://github.com/user-attachments/assets/14018d8b-4056-4d09-bcf0-63ba94a164f5" />

| Job      | Steps                                                                                                                                                                                            |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `build`  | `npm ci` → `npm run build` in `client/` → upload `client/dist/` as an artifact                                                                                                                   |
| `test`   | Starts the Vite dev server and runs the Cypress E2E tests                                                                                                                                        |
| `deploy` | Azure OIDC login → create resource group if missing → deploy `main.bicep` → install API prod deps → deploy `api/` to the Function App → sync skills and projects into Cosmos DB → upload `dist/` to `$web` (Entra ID auth) → logout |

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
| `AZURE_PRINCIPAL_ID`    | Object ID of the CI service principal (Enterprise applications → Object ID, or `az ad sp show --id <client-id> --query id -o tsv`) |

### 2. Control-plane permissions for the CI identity

The CI identity must be able to create resource groups, deploy resources **and create role assignments** (e.g. *Owner*, or *Contributor* + *Role Based Access Control Administrator*), because the Bicep modules assign RBAC roles. It needs no storage key access: the blob upload uses its Entra ID token and the *Storage Blob Data Contributor* role granted in `storage_account.bicep`.

### 3. Cosmos DB data access

Cosmos DB data-plane roles are separate from Azure RBAC, and three identities need one:

| Identity             | Role granted by                                             | Scope                            |
| -------------------- | ----------------------------------------------------------- | -------------------------------- |
| Function App (MI)    | `functions.bicep`                                           | whole account                    |
| CI identity (seeder) | `database.bicep`                                            | whole account                    |
| You (local dev)      | you, manually                                               | your choice                      |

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

Registers a visitor, or updates `last_visit` for a returning one. No request body: the visitor is identified from the last `X-Forwarded-For` address (the one added by Azure's front end) and the `User-Agent` header.

| Status | Body                                            |
| ------ | ----------------------------------------------- |
| `200`  | `{ "message": "Visitor updated successfully" }` |
| `500`  | `{ "error": "Something went wrong" }`           |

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
    { "label": "Cloud", "items": ["Azure", "Blob Storage", "Managed Identity", "Bicep", "Cosmos DB"] },
    { "label": "DevOps", "items": ["GitHub Actions", "OpenID Connect", "Azure CLI"] },
    { "label": "Testing", "items": ["Cypress"] }
  ]
}
```

### `GET /projects`

Returns the projects, sorted by their `order` field. Cached for 5 minutes (`Cache-Control: public, max-age=300`).

```json
{
  "projects": [
    {
      "title": "Keyless Azure portfolio",
      "description": "This site: ...",
      "stack": ["Azure", "Bicep", "GitHub Actions", "Cosmos DB", "Vue"],
      "link": "https://github.com/YassineOuri/azure-static-website-deployment"
    }
  ]
}
```

## Known limitations / TODO

- The API base URL is hard-coded in `client/src/App.vue`; consider a Vite env variable (`VITE_API_URL`).
- Skill group order from `GET /skills` is not guaranteed; there is no explicit sort field.
- `GET /visits` runs a cross-partition `COUNT` on every call; fine at portfolio scale, but a cached counter would scale better.
