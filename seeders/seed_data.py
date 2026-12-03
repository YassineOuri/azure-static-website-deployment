import json
import os
from pathlib import Path

from azure.cosmos import CosmosClient
from azure.identity import DefaultAzureCredential


DATABASE_NAME = "portfolio_db"
CONTAINER_NAME = "content"
DATA_DIR = Path(__file__).parent / "data"

# Document type (the container's partition key) -> data file
DATASETS = {
    "skill": "skills.json",
    "project": "projects.json",
}


def load(file_name):
    items = json.loads((DATA_DIR / file_name).read_text(encoding="utf-8"))

    if not items:
        raise SystemExit(f"{file_name} is empty; refusing to sync (would delete everything).")

    ids = [item["id"] for item in items]
    if len(ids) != len(set(ids)):
        raise SystemExit(f"Duplicate id values in {file_name}.")

    return items


def sync(container, doc_type, items):
    # 1. Upsert everything in the file
    for item in items:
        container.upsert_item({**item, "type": doc_type})
        print(f"Upserted: {doc_type}/{item['id']}")

    # 2. Delete anything of this type that is no longer in the file.
    #    Each type is its own partition, so this is a single-partition query.
    desired = {item["id"] for item in items}

    existing = container.query_items(
        query="SELECT c.id FROM c",
        partition_key=doc_type,
    )

    removed = 0
    for doc in list(existing):
        if doc["id"] not in desired:
            container.delete_item(item=doc["id"], partition_key=doc_type)
            print(f"Deleted: {doc_type}/{doc['id']}")
            removed += 1

    print(f"{doc_type}: {len(items)} synced, {removed} removed.")


def main():
    # Validate every file before touching the database
    datasets = {doc_type: load(file_name) for doc_type, file_name in DATASETS.items()}

    endpoint = os.environ["COSMOS_DB_ENDPOINT"]

    client = CosmosClient(endpoint, credential=DefaultAzureCredential())
    container = client.get_database_client(DATABASE_NAME).get_container_client(CONTAINER_NAME)

    for doc_type, items in datasets.items():
        sync(container, doc_type, items)


if __name__ == "__main__":
    main()
