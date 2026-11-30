import os

from azure.cosmos import CosmosClient
from azure.identity import DefaultAzureCredential


DATABASE_NAME = "portfolio_db"
CONTAINER_NAME = "skills"

SKILLS = [
    # Cloud
    {"skill_id": "azure",           "label": "Azure",           "group": "Cloud"},
    {"skill_id": "blob-storage",    "label": "Blob Storage",    "group": "Cloud"},
    {"skill_id": "managed-identity","label": "Managed Identity","group": "Cloud"},
    {"skill_id": "bicep",           "label": "Bicep",           "group": "Cloud"},
    {"skill_id": "cosmos-db",       "label": "Cosmos DB",       "group": "Cloud"},

    # DevOps
    {"skill_id": "github-actions",  "label": "GitHub Actions",  "group": "DevOps"},
    {"skill_id": "oidc",            "label": "OpenID Connect",  "group": "DevOps"},
    {"skill_id": "azure-cli",       "label": "Azure CLI",       "group": "DevOps"},

    # Testing
    {"skill_id": "cypress",         "label": "Cypress",         "group": "Testing"}
]


def main():
    if not SKILLS:
        raise SystemExit("SKILLS is empty; refusing to sync (would delete everything).")

    ids = [s["skill_id"] for s in SKILLS]
    if len(ids) != len(set(ids)):
        raise SystemExit("Duplicate skill_id values in SKILLS.")

    endpoint = os.environ["COSMOS_DB_ENDPOINT"]

    client = CosmosClient(endpoint, credential=DefaultAzureCredential())
    container = client.get_database_client(DATABASE_NAME).get_container_client(CONTAINER_NAME)

    # 1. Upsert everything in the list
    for skill in SKILLS:
        item = {"id": skill["skill_id"], **skill}
        container.upsert_item(item)
        print(f"Upserted: {item['skill_id']} ({item['group']})")

    # 2. Delete anything in the container that is no longer in the list.
    #    Compare (id, group) pairs, because group is the partition key:
    #    a skill that moved to another group leaves a stale copy behind.
    desired = {(s["skill_id"], s["group"]) for s in SKILLS}

    existing = container.query_items(
        query='SELECT c.id, c["group"] AS grp FROM c',
        enable_cross_partition_query=True,
    )

    removed = 0
    for doc in list(existing):
        if (doc["id"], doc["grp"]) not in desired:
            container.delete_item(item=doc["id"], partition_key=doc["grp"])
            print(f"Deleted: {doc['id']} ({doc['grp']})")
            removed += 1

    print(f"Done. {len(SKILLS)} items synced, {removed} removed.")


if __name__ == "__main__":
    main()