import os

from azure.cosmos import CosmosClient, PartitionKey
from azure.identity import DefaultAzureCredential


DATABASE_NAME = "portfolio_db"
CONTAINER_NAME = "skills"

SKILLS = [
    # Frontend
    {"skill_id": "vue",             "label": "Vue",             "group": "Frontend"},
    {"skill_id": "javascript",      "label": "JavaScript",      "group": "Frontend"},
    {"skill_id": "vite",            "label": "Vite",            "group": "Frontend"},
    {"skill_id": "css",             "label": "CSS",             "group": "Frontend"},

    # Backend
    {"skill_id": "nodejs",          "label": "Node.js",         "group": "Backend"},
    {"skill_id": "azure-functions", "label": "Azure Functions", "group": "Backend"},
    {"skill_id": "php",             "label": "PHP",             "group": "Backend"},
    {"skill_id": "laravel",         "label": "Laravel",         "group": "Backend"},
    {"skill_id": "python",          "label": "Python",          "group": "Backend"},

    # Data
    {"skill_id": "cosmos-db",       "label": "Cosmos DB",       "group": "Data"},
    {"skill_id": "sql",             "label": "SQL",             "group": "Data"},

    # Cloud
    {"skill_id": "azure",           "label": "Azure",           "group": "Cloud"},
    {"skill_id": "blob-storage",    "label": "Blob Storage",    "group": "Cloud"},
    {"skill_id": "managed-identity","label": "Managed Identity","group": "Cloud"},
    {"skill_id": "bicep",           "label": "Bicep",           "group": "Cloud"},

    # DevOps
    {"skill_id": "github-actions",  "label": "GitHub Actions",  "group": "DevOps"},
    {"skill_id": "oidc",            "label": "OpenID Connect",  "group": "DevOps"},
    {"skill_id": "azure-cli",       "label": "Azure CLI",       "group": "DevOps"},

    # Testing
    {"skill_id": "cypress",         "label": "Cypress",         "group": "Testing"},
]


def main():
    endpoint = os.environ["COSMOS_DB_ENDPOINT"]

    client = CosmosClient(endpoint, credential=DefaultAzureCredential())
    container = client.get_database_client(DATABASE_NAME).get_container_client(CONTAINER_NAME)


    print(f"Container ready: {DATABASE_NAME}/{CONTAINER_NAME}")

    for skill in SKILLS:
        item = {"id": skill["skill_id"], **skill}
        container.upsert_item(item)
        print(f"Upserted: {item['skill_id']} ({item['group']})")

    print(f"Done. {len(SKILLS)} items.")


if __name__ == "__main__":
    main()