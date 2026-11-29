<script setup>
import './style.css'
import { ref, onMounted } from 'vue'

const name = 'Yassine Ouri'
const role = 'Cloud Engineer'
const intro = 'I design and build reliable web applications, from database to interface.'
const email = 'yassine.ouri7319@gmail.com'

const API_BASE = 'https://func-mos6keloe4inq.azurewebsites.net/api'
const VISITS_URL = `${API_BASE}/visits`
const SKILLS_URL = `${API_BASE}/skills`

const visits = ref(null)
const skillGroups = ref([])

const projects = [
  { title: 'Project One', description: 'Short description of the first project.', stack: ['Vue', 'Laravel'], link: '#' },
  { title: 'Project Two', description: 'Short description of the second project.', stack: ['Python', 'SQL'], link: '#' },
  { title: 'Project Three', description: 'Short description of the third project.', stack: ['JavaScript', 'PHP'], link: '#' },
]

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function getVisitorId() {
  try {
    let id = localStorage.getItem('visitor_id')
    if (!id || !UUID_RE.test(id)) {
      id = crypto.randomUUID()
      localStorage.setItem('visitor_id', id)
    }
    return id
  } catch {
    return null
  }
}

async function loadVisits() {
  try {
    const visitorId = getVisitorId()

    if (visitorId) {
      const trackResponse = await fetch(VISITS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitor_id: visitorId }),
      })
      if (!trackResponse.ok) {
        throw new Error(`Visitor tracking failed: HTTP ${trackResponse.status}`)
      }
    }

    const response = await fetch(VISITS_URL)
    if (!response.ok) {
      throw new Error(`Failed to retrieve visitors: HTTP ${response.status}`)
    }
    visits.value = (await response.json()).total_visitors
  } catch (err) {
    console.error('Failed to track visitor:', err)
  }
}

async function loadSkills() {
  try {
    const response = await fetch(SKILLS_URL)
    if (!response.ok) {
      throw new Error(`Failed to retrieve skills: HTTP ${response.status}`)
    }
    skillGroups.value = (await response.json()).skill_groups
  } catch (err) {
    console.error('Failed to load skills:', err)
  }
}

onMounted(() => {
  loadVisits()
  loadSkills()
})
</script>

<template>
  <header class="nav">
    <div class="container nav-inner">
      <a href="#top" class="brand">{{ name }}</a>
      <nav aria-label="Primary">
        <a href="#about">About</a>
        <a href="#projects">Projects</a>
        <a href="#contact">Contact</a>
      </nav>
    </div>
  </header>

  <main id="top">
    <section class="hero">
      <div class="container hero-grid">
        <div>
          <h1>{{ name }}</h1>
          <p class="role">{{ role }}</p>
          <p class="intro">{{ intro }}</p>
          <div class="actions">
            <a href="#projects" class="btn btn-primary">View projects</a>
            <a href="#contact" class="btn btn-ghost">Get in touch</a>
          </div>

          <p class="visits">
            <span class="visits-dot" aria-hidden="true"></span>
            <span class="visits-label">Total visitors</span>
            <span class="visits-count">
              {{ visits === null ? '—' : visits.toLocaleString() }}
            </span>
          </p>
        </div>

        <aside class="stack" aria-label="Technical skills">
          <h2>Stack</h2>
          <dl>
            <div v-for="group in skillGroups" :key="group.label" class="stack-row">
              <dt>{{ group.label }}</dt>
              <dd>
                <span v-for="item in group.items" :key="item" class="chip">
                  {{ item }}
                </span>
              </dd>
            </div>
          </dl>
        </aside>
      </div>
    </section>

    <section id="about" class="section">
      <div class="container split">
        <h2>About</h2>
        <p>
          A few lines about who you are, what you do and what you enjoy building.
          Mention the kind of teams you work with and the problems you like to solve.
        </p>
      </div>
    </section>

    <section id="projects" class="section section-surface">
      <div class="container split">
        <h2>Selected projects</h2>
        <ul class="projects">
          <li v-for="project in projects" :key="project.title">
            <a :href="project.link" class="project">
              <div>
                <h3>{{ project.title }}</h3>
                <p>{{ project.description }}</p>
                <span class="tags">{{ project.stack.join(', ') }}</span>
              </div>
              <span class="arrow" aria-hidden="true">↗</span>
            </a>
          </li>
        </ul>
      </div>
    </section>

    <section id="contact" class="section">
      <div class="container split">
        <h2>Contact</h2>
        <div>
          <p class="contact-lead">
            Have a project in mind or want to talk about a role?
          </p>
          <a :href="`mailto:${email}`" class="email">{{ email }}</a>
        </div>
      </div>
    </section>
  </main>

  <footer class="footer">
    <div class="container">© {{ new Date().getFullYear() }} {{ name }}</div>
  </footer>
</template>