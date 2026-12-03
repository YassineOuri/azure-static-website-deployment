
@description('Object ID of the GitHub Actions service principal, used for its role assignments.')
param GHActionsPrincipalID string




module storageAccountModule './storage_account.bicep' = {
  name: 'storageDeploy'
  params: {
    location: resourceGroup().location
    GHActionsPrincipalID: GHActionsPrincipalID
  }
}

module cosmosDbModule './database.bicep' = {
  name : 'cosmosDeploy'
  params: {
    GHActionsPrincipalID: GHActionsPrincipalID
  }
}


module functionAppModule './functions.bicep' = {
  name: 'functionsDeploy'
  params: {
    cosmosDBName : cosmosDbModule.outputs.cosmosName
    cosmosEndpoint : cosmosDbModule.outputs.cosmosEndpoint
    storageAccountName: storageAccountModule.outputs.storageAccountName
    location: resourceGroup().location
    static_site_origin: endsWith(storageAccountModule.outputs.websiteUrl, '/') ? take(storageAccountModule.outputs.websiteUrl, length(storageAccountModule.outputs.websiteUrl) - 1) : storageAccountModule.outputs.websiteUrl
  }
}

output storageAccountName string = storageAccountModule.outputs.storageAccountName
output websiteUrl string = storageAccountModule.outputs.websiteUrl
output functionAppEndpoint string = functionAppModule.outputs.functionAppEndpoint
output functionAppName string = functionAppModule.outputs.functionAppName
output cosmosEndpoint string = cosmosDbModule.outputs.cosmosEndpoint
output cosmosDBName string = cosmosDbModule.outputs.cosmosName
