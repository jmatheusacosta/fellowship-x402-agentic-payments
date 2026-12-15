import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { REDE_BASE_SEPOLIA } from '@app/shared';
import { handle } from '@hono/aws-lambda';
import { criarAppBuyer } from './app.js';
import { criarVerificadorCognito } from './auth.js';
import { RepositorioTarefasDynamo } from './repositorio.js';

function exigirEnv(nome: string): string {
  const valor = process.env[nome];
  if (!valor) {
    throw new Error(`Variável de ambiente obrigatória ausente: ${nome}`);
  }
  return valor;
}

export function criarHandlerApiLambda() {
  const regiao = process.env.AWS_REGION ?? 'us-east-1';
  const tableName = exigirEnv('TAREFAS_TABLE_NAME');
  const userPoolId = exigirEnv('COGNITO_USER_POOL_ID');
  const clientId = exigirEnv('COGNITO_CLIENT_ID');
  const workerFunctionName = exigirEnv('WORKER_FUNCTION_NAME');
  const sellerUrl = exigirEnv('SELLER_API_URL');

  const ddbClient = new DynamoDBClient({ region: regiao });
  const lambdaClient = new LambdaClient({ region: regiao });

  const app = criarAppBuyer({
    repositorio: new RepositorioTarefasDynamo(ddbClient, tableName),
    verificarToken: criarVerificadorCognito({ userPoolId, clientId }),
    invocarWorker: async (tarefaId: string) => {
      await lambdaClient.send(
        new InvokeCommand({
          FunctionName: workerFunctionName,
          InvocationType: 'Event',
          Payload: Buffer.from(JSON.stringify({ tarefaId })),
        }),
      );
    },
    config: {
      tetoPadraoUsdc: process.env.TETO_PADRAO_USDC ?? '0.05',
      tetoMaximoUsdc: process.env.TETO_MAXIMO_USDC ?? '0.05',
      rede: REDE_BASE_SEPOLIA,
      sellerUrl,
      ...(process.env.CORS_ORIGINS
        ? { corsOrigins: process.env.CORS_ORIGINS.split(',').map((s) => s.trim()) }
        : {}),
    },
  });

  return handle(app);
}

export const handler =
  process.env.AWS_LAMBDA_FUNCTION_NAME !== undefined ? criarHandlerApiLambda() : undefined;
