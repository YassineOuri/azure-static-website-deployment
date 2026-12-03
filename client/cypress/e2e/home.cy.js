
describe('portfolio homepage', () => {
  beforeEach(() => {
    cy.intercept('POST', '**/api/visits', {
      statusCode: 200,
      body: {
        message: 'Visitor updated successfully'
      }
    }).as('trackVisitor')

    cy.intercept('GET', '**/api/visits', {
      statusCode: 200,
      body: {
        total_visitors: 150
      }
    }).as('getVisitors')

    cy.intercept('GET', '**/api/skills', {
      statusCode: 200,
      body: {
        skill_groups: [{ label: 'Cloud', items: ['Azure', 'Bicep'] }]
      }
    }).as('getSkills')

    cy.intercept('GET', '**/api/projects', {
      statusCode: 200,
      body: {
        projects: [{
          title: 'Keyless Azure portfolio',
          description: 'This site.',
          stack: ['Azure', 'Bicep'],
          link: 'https://github.com/YassineOuri/azure-static-website-deployment'
        }]
      }
    }).as('getProjects')
  })

  it('displays the portfolio owner', () => {
    cy.visit('/')
    cy.get('h1').should('have.text', 'Yassine Ouri')
  })

  it('displays the skills from the API', () => {
    cy.visit('/')
    cy.wait('@getSkills')

    cy.get('.stack-row dt').should('have.text', 'Cloud')
    cy.get('.stack-row .chip').should('have.length', 2)
  })

  it('displays the projects from the API', () => {
    cy.visit('/')
    cy.wait('@getProjects')

    cy.get('.projects h3').should('have.text', 'Keyless Azure portfolio')
    cy.get('.projects a')
      .should('have.attr', 'href', 'https://github.com/YassineOuri/azure-static-website-deployment')
  })

  it('sends no visitor identifier from the browser', () => {
    cy.visit('/')
    cy.wait('@trackVisitor').its('request.body').should('be.empty')
  })

  it('registers or updates the visitor on page load', () => {
    cy.visit('/')
    cy.wait('@trackVisitor')
      .its('request.method')
      .should('equal', 'POST')
  })

  it('retrieves and displays the total number of visitors', () => {
    cy.visit('/')

    cy.wait('@trackVisitor')
    cy.wait('@getVisitors')

    cy.get('.visits-count').should('have.text', '150')
  })

  it('displays a formatted visitor count', () => {
    cy.intercept('GET', '**/api/visits', {
      statusCode: 200,
      body: { total_visitors: 12500 }
    }).as('getLargeVisitorCount')

    cy.visit('/')

    cy.wait('@trackVisitor')
    cy.wait('@getLargeVisitorCount')

    cy.get('.visits-count').should('have.text', '12,500')
  })

  it('handles visitor API errors gracefully', () => {
    cy.intercept('POST', '**/api/visits', {
      statusCode: 500,
      body: { error: 'Something went wrong' }
    }).as('trackVisitorError')

    cy.visit('/')

    cy.wait('@trackVisitorError')

    cy.get('.visits-count').should('have.text', '—')
  })
})
