

param GHActionsPrincipalID string


@description('Primary region for all Azure resources')
@minLength(1)
param location string = resourceGroup().location 

@description('A unique token used for resource name generation.')
@minLength(3)
param resourceToken string = toLower(uniqueString(subscription().id, location))

@description('A globally unique name for your deployed function app.')
param resourceName string = 'cosmos-${resourceToken}'





resource databaseAccount 'Microsoft.DocumentDB/databaseAccounts@2021-10-15' = {
  name: resourceName
  location: location
  kind: 'GlobalDocumentDB'
  properties: {
    capabilities: []
    consistencyPolicy: {
      defaultConsistencyLevel: 'BoundedStaleness'
      maxIntervalInSeconds: 10
      maxStalenessPrefix: 200
    }
    databaseAccountOfferType: 'Standard'
    defaultIdentity: 'FirstPartyIdentity'
    disableKeyBasedMetadataWriteAccess: true
    disableLocalAuth: true
    enableAnalyticalStorage: false
    enableAutomaticFailover: false
    enableFreeTier: true
    enableMultipleWriteLocations: false
    ipRules: []
    isVirtualNetworkFilterEnabled: false
    locations: [
      {
        failoverPriority: 0
        isZoneRedundant: false
        locationName: location
      }
    ]
    networkAclBypass: 'None'
    networkAclBypassResourceIds: []
    publicNetworkAccess: 'Enabled'
    virtualNetworkRules: []
  }
}


resource sqlDatabase 'Microsoft.DocumentDB/databaseAccounts/sqlDatabases@2024-05-15' = {
  parent: databaseAccount
  name: 'portfolio_db'
  properties: {
    resource: {
      id: 'portfolio_db'
    }
    options: {}
  }
}

resource countersContainer 'Microsoft.DocumentDB/databaseAccounts/sqlDatabases/containers@2024-05-15' = {
  parent: sqlDatabase
  name: 'visitors'
  properties: {
    resource: {
      id: 'visitors'
      partitionKey: {
        paths: [
          '/visitor_id'
        ]
        kind: 'Hash'
        version: 2
      }
    }
    options: {}
  }
}


// Skills and projects share one container (partitioned by document type) so the
// account stays at 2 x 400 RU/s, inside the 1000 RU/s free tier.
resource contentContainer 'Microsoft.DocumentDB/databaseAccounts/sqlDatabases/containers@2024-05-15' = {
  parent: sqlDatabase
  name: 'content'
  properties: {
    resource: {
      id: 'content'
      partitionKey: {
        paths: [
          '/type'
        ]
        kind: 'Hash'
        version: 2
      }
    }
    options: {}
  }
}

resource GHActionsCosmosContributor 'Microsoft.DocumentDB/databaseAccounts/sqlRoleAssignments@2024-05-15' = {
  name: guid(subscription().id, databaseAccount.id, GHActionsPrincipalID, 'Cosmos DB Built-in Data Contributor')
  parent: databaseAccount
  properties: {
    roleDefinitionId: '${databaseAccount.id}/sqlRoleDefinitions/00000000-0000-0000-0000-000000000002'
    principalId: GHActionsPrincipalID
    scope: databaseAccount.id
  }
}


output cosmosEndpoint string = databaseAccount.properties.documentEndpoint
output cosmosName string = databaseAccount.name
