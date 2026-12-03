
param GHActionsPrincipalID string
param location string = resourceGroup().location
@minLength(3)
@maxLength(24)
param storageAccountName string = 'stweb${uniqueString(resourceGroup().id)}'






resource storageAccount 'Microsoft.Storage/storageAccounts@2025-06-01' = {
  name: storageAccountName
  location: location
  kind: 'StorageV2'
  sku : {
    name: 'Standard_LRS'
  }

  properties: {
    accessTier: 'Hot'
    supportsHttpsTrafficOnly: true
    minimumTlsVersion: 'TLS1_2'
    allowBlobPublicAccess: false
  }
}



resource blobService 'Microsoft.Storage/storageAccounts/blobServices@2025-08-01' = {
    parent: storageAccount
    name: 'default'
    properties: {
      staticWebsite: {
        enabled: true
        indexDocument: 'index.html'
        errorDocument404Path: '404.html'
      }
    }
}


resource GHActionsBlobContributor 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storageAccount.id, GHActionsPrincipalID, 'Storage Blob Data Contributor')
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'ba92f5b4-2d11-453d-a403-e96b0029c9fe')
    principalId: GHActionsPrincipalID
    principalType: 'ServicePrincipal'
  }
  scope: storageAccount
}


output storageAccountName string = storageAccount.name
output websiteUrl string = storageAccount.properties.primaryEndpoints.web
