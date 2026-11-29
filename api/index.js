const { app } = require('@azure/functions');
const { DefaultAzureCredential } = require('@azure/identity');
const { CosmosClient } = require('@azure/cosmos');

const client = new CosmosClient({
  endpoint: process.env.COSMOS_DB_ENDPOINT,
  aadCredentials: new DefaultAzureCredential({
    managedIdentityClientId: process.env.AZURE_CLIENT_ID
  }),
});

const database = client.database('portfolio_db');
const visitorsContainer = database.container('visitors');
const skillsContainer = database.container('skills');

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------- Visitors ----------

async function updateVisitor(visitorId) {
  const now = new Date().toISOString();

  try {
    await visitorsContainer.items.create({
      id: visitorId,
      visitor_id: visitorId,
      first_visit: now,
      last_visit: now
    });
  } catch (err) {
    if (err.code === 409) {
      await visitorsContainer.item(visitorId, visitorId).patch([
        { op: 'set', path: '/last_visit', value: now }
      ]);
    } else {
      throw err;
    }
  }
}

async function getTotalVisitors() {
  const { resources } = await visitorsContainer.items.query({
    query: 'SELECT VALUE COUNT(1) FROM c'
  }).fetchAll();

  return resources[0] ?? 0;
}

// ---------- Skills ----------


async function getSkillGroups() {
  const { resources } = await skillsContainer.items.query({
    query: 'SELECT c.skill_id, c.label, c["group"] AS skill_group FROM c'
  }).fetchAll();

  const groups = new Map();

  for (const skill of resources) {
    if (!groups.has(skill.skill_group)) {
      groups.set(skill.skill_group, []);
    }
    groups.get(skill.skill_group).push(skill.label);
  }

  return [...groups].map(([label, items]) => ({ label, items }));
}

// ---------- Endpoints ----------

app.http('visits', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  route: 'visits',

  handler: async (request, context) => {
    try {
      if (request.method === 'GET') {
        const totalVisitors = await getTotalVisitors();

        return {
          status: 200,
          jsonBody: { total_visitors: totalVisitors }
        };
      }

      // POST: the browser generates the visitor_id and keeps it in localStorage
      let body;
      try {
        body = await request.json();
      } catch {
        body = null;
      }

      const visitorId = body?.visitor_id;

      if (typeof visitorId !== 'string' || !UUID_RE.test(visitorId)) {
        return {
          status: 400,
          jsonBody: { error: 'Invalid visitor_id' }
        };
      }

      await updateVisitor(visitorId);

      return {
        status: 200,
        jsonBody: {
          visitor_id: visitorId,
          message: 'Visitor updated successfully'
        }
      };

    } catch (err) {
      context.error(err);

      return {
        status: 500,
        jsonBody: { error: 'Something went wrong' }
      };
    }
  },
});

app.http('skills', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'skills',

  handler: async (request, context) => {
    try {
      const skillGroups = await getSkillGroups();

      return {
        status: 200,
        headers: { 'Cache-Control': 'public, max-age=300' },
        jsonBody: { skill_groups: skillGroups }
      };
    } catch (err) {
      context.error(err);

      return {
        status: 500,
        jsonBody: { error: 'Something went wrong' }
      };
    }
  },
});