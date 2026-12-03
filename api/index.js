const { app } = require('@azure/functions');
const { DefaultAzureCredential } = require('@azure/identity');
const { CosmosClient } = require('@azure/cosmos');
const { createHmac } = require('node:crypto');

const client = new CosmosClient({
  endpoint: process.env.COSMOS_DB_ENDPOINT,
  aadCredentials: new DefaultAzureCredential({
    managedIdentityClientId: process.env.AZURE_CLIENT_ID
  }),
});

const database = client.database('portfolio_db');
const visitorsContainer = database.container('visitors');
// Skills and projects, partitioned by document type
const contentContainer = database.container('content');

// ---------- Visitors ----------

// Azure's front end appends the caller's address last; earlier entries can be
// set by the client, so only the last one is trusted.
function getClientIp(request) {
  const forwarded = request.headers.get('x-forwarded-for') ?? '';
  const last = forwarded.split(',').pop().trim();

  if (last.startsWith('[')) {
    return last.slice(1, last.indexOf(']'));      // [IPv6]:port
  }
  if (last.split(':').length === 2) {
    return last.split(':')[0];                     // IPv4:port
  }
  return last;                                     // bare IPv4 / IPv6
}

// The raw IP is never stored: a salted hash of IP + user agent identifies the visitor.
function getVisitorId(request) {
  const ip = getClientIp(request) || 'unknown';
  const userAgent = request.headers.get('user-agent') ?? '';

  return createHmac('sha256', process.env.VISITOR_HASH_SALT)
    .update(`${ip}|${userAgent}`)
    .digest('hex');
}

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

// ---------- Content ----------

async function getContent(type, query) {
  const { resources } = await contentContainer.items
    .query(query, { partitionKey: type })
    .fetchAll();

  return resources;
}

async function getSkillGroups() {
  const skills = await getContent(
    'skill',
    'SELECT c.label, c["group"] AS skill_group FROM c'
  );

  const groups = new Map();

  for (const skill of skills) {
    if (!groups.has(skill.skill_group)) {
      groups.set(skill.skill_group, []);
    }
    groups.get(skill.skill_group).push(skill.label);
  }

  return [...groups].map(([label, items]) => ({ label, items }));
}

async function getProjects() {
  const projects = await getContent(
    'project',
    'SELECT c.title, c.description, c.stack, c.link, c["order"] FROM c'
  );

  return projects
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map(({ order, ...project }) => project);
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

      // POST: the visitor is identified server-side, nothing is trusted from the body
      await updateVisitor(getVisitorId(request));

      return {
        status: 200,
        jsonBody: { message: 'Visitor updated successfully' }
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

app.http('projects', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'projects',

  handler: async (request, context) => {
    try {
      const projects = await getProjects();

      return {
        status: 200,
        headers: { 'Cache-Control': 'public, max-age=300' },
        jsonBody: { projects }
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
