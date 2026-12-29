import readline from 'readline/promises';
import { stdin as input, stdout as output } from 'process';

const rl = readline.createInterface({ input, output });

async function gql(token, query, variables = {}) {
  const endpoint = "https://backboard.railway.com/graphql/v2";
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ query, variables })
  });
  const data = await res.json();
  if (data.errors) throw new Error(data.errors[0].message);
  return data.data;
}

async function main() {
  console.log('\n🚂 === Termux Direct Railway Cloud Deployer ===\n');
  const token = (await rl.question('1. Paste Railway Account Token: ')).trim();
  const password = (await rl.question('2. Set Master Dashboard Password: ')).trim();
  rl.close();

  // 1. Create Project
  console.log('⏳ Creating Railway Project "nexusbrowser"...');
  const projData = await gql(token, `
    mutation {
      projectCreate(input: { name: "nexusbrowser" }) {
        id
        environments { edges { node { id name } } }
      }
    }
  `);
  const projectId = projData.projectCreate.id;
  const envId = projData.projectCreate.environments.edges[0].node.id;

  // 2. Create Service connected to your GitHub Repo
  console.log('🔗 Connecting GitHub repo kumarsumit68439-code/nexusbrowser...');
  const svcData = await gql(token, `
    mutation($projectId: String!) {
      serviceCreate(input: {
        projectId: $projectId,
        name: "nexusbrowser-os",
        source: { repo: "kumarsumit68439-code/nexusbrowser" }
      }) { id }
    }
  `, { projectId });
  const serviceId = svcData.serviceCreate.id;

  // 3. Set Master Password & Port Variables
  console.log('🔐 Setting NEXUS_PASSWORD & PORT=9222...');
  await gql(token, `
    mutation($input: VariableCollectionUpsertInput!) {
      variableCollectionUpsert(input: $input)
    }
  `, {
    input: {
      projectId,
      environmentId: envId,
      serviceId,
      variables: {
        NEXUS_PASSWORD: password,
        PORT: '9222',
        HOST: '0.0.0.0'
      }
    }
  });

  // 4. Generate Public Domain
  console.log('🌐 Generating Public HTTPS Domain...');
  const domData = await gql(token, `
    mutation($input: ServiceDomainCreateInput!) {
      serviceDomainCreate(input: $input) { domain }
    }
  `, { input: { environmentId: envId, serviceId } });

  console.log('\n✅ DEPLOYMENT TRIGGERED SUCCESSFULLY!');
  console.log('🌍 Your Permanent 24/7 URL: https://' + domData.serviceDomainCreate.domain);
  console.log('⏳ Wait ~2 minutes for Docker build to finish, then open the URL and enter your password!\n');
}

main().catch(e => { console.error('❌ Deploy Error:', e.message); process.exit(1); });
