
describe('portfolio homepage', () => {
  beforeEach(() => {
    cy.intercept('POST', '**/api/visits', {
      statusCode: 200,
      body: {
        visitor_id: '550e8400-e29b-41d4-a716-446655440000',
        message: 'Visitor updated successfully'
      }
    }).as('trackVisitor')

    cy.intercept('GET', '**/api/visits', {
      statusCode: 200,
      body: {
        total_visitors: 150
      }
    }).as('getVisitors')
  })

  it('displays the portfolio owner', () => {
    cy.visit('/')
    cy.get('h1').should('have.text', 'Yassine Ouri')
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
