import os

from azure.cosmos import CosmosClient, PartitionKey
from azure.identity import DefaultAzureCredential


DATABASE_NAME = "portfolio_db"
CONTAINER_NAME = "skills"

SKILLS = [
    {"skill_id": "vue",        "label": "Vue",        "group": "Frontend"},
    {"skill_id": "javascript", "label": "JavaScript", "group": "Frontend"},
    {"skill_id": "php",        "label": "PHP",        "group": "Backend"},
    {"skill_id": "laravel",    "label": "Laravel",    "group": "Backend"},
    {"skill_id": "python",     "label": "Python",     "group": "Backend"},
    {"skill_id": "sql",        "label": "SQL",        "group": "Data"},
]


def main():
    endpoint = os.environ["COSMOS_DB_ENDPOINT"]

    client = CosmosClient(endpoint, credential=DefaultAzureCredential())

    database = client.create_database_if_not_exists(id=DATABASE_NAME)
    container = database.create_container_if_not_exists(
        id=CONTAINER_NAME,
        partition_key=PartitionKey(path="/group"),
    )
    print(f"Container ready: {DATABASE_NAME}/{CONTAINER_NAME}")

    for skill in SKILLS:
        item = {"id": skill["skill_id"], **skill}
        container.upsert_item(item)
        print(f"Upserted: {item['skill_id']} ({item['group']})")

    print(f"Done. {len(SKILLS)} items.")


if __name__ == "__main__":
    main()