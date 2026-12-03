using './main.bicep'

// Object ID of the GitHub Actions service principal (not its client ID).
// Read from the environment so the value stays in the AZURE_CI_PRINCIPAL_ID repository secret.
param ciPrincipalId = readEnvironmentVariable('CI_PRINCIPAL_ID')
