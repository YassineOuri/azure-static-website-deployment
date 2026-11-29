
const { app } = require('@azure/functions');
const { DefaultAzureCredential } = require('@azure/identity');
const { CosmosClient } = require('@azure/cosmos');
const { randomUUID } = require('node:crypto');

const client = new CosmosClient({
  endpoint: process.env.COSMOS_DB_ENDPOINT,
  aadCredentials: new DefaultAzureCredential({
    managedIdentityClientId: process.env.AZURE_CLIENT_ID
  }),
});

const container = client.database('portfolio_db').container('visitors');

const COOKIE_NAME = 'visitor_id';
const COOKIE_MAX_AGE = 31536000;

function getVisitorId(request) {
  const cookies = request.headers.get('cookie') || '';

  const match = cookies.match(
    new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]*)`)
  );

  const existingId = match?.[1];

  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (existingId && uuidRegex.test(existingId)) {
    return { visitorId: existingId, isNew: false };
  }

  return {
    visitorId: randomUUID(),
    isNew: true
  };
}

async function updateVisitor(visitorId) {
  const now = new Date().toISOString();

  try {
    await container.items.create({
      id: visitorId,
      visitor_id: visitorId,
      first_visit: now,
      last_visit: now
    });

  } catch (err) {
    if (err.code === 409) {
      await container.item(visitorId, visitorId).patch([
        {
          op: 'set',
          path: '/last_visit',
          value: now
        }
      ]);
    } else {
      throw err;
    }
  }
}

async function getTotalVisitors() {
  const { resources } = await container.items.query({
    query: 'SELECT VALUE COUNT(1) FROM c'
  }).fetchAll();

  return resources[0] ?? 0;
}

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
          jsonBody: {
            total_visitors: totalVisitors
          }
        };
      }

      const { visitorId, isNew } = getVisitorId(request);

      await updateVisitor(visitorId);

      const headers = {};

      if (isNew) {
        headers['Set-Cookie'] =
          `${COOKIE_NAME}=${visitorId}; Max-Age=${COOKIE_MAX_AGE}; Path=/; HttpOnly; Secure; SameSite=Lax`;
      }

      return {
        status: 200,
        headers,
        jsonBody: {
          visitor_id: visitorId,
          message: 'Visitor updated successfully'
        }
      };

    } catch (err) {
      context.error(err);

      return {
        status: 500,
        jsonBody: {
          error: 'Something went wrong'
        }
      };
    }
  },
});
