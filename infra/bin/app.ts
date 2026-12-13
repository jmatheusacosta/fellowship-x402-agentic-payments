#!/usr/bin/env node
import { App, Validations } from 'aws-cdk-lib';
import { AwsSolutionsChecks } from 'cdk-nag';
import { BuyerStack } from '../lib/buyer-stack.js';
import { CarteiraStack } from '../lib/carteira-stack.js';
import { FundacaoStack } from '../lib/fundacao-stack.js';
import { SellerStack } from '../lib/seller-stack.js';

const app = new App();

function contextoTexto(chave: string, padrao: string): string {
  const valor: unknown = app.node.tryGetContext(chave);
  return typeof valor === 'string' && valor.length > 0 ? valor : padrao;
}

const regiao = contextoTexto('regiao', 'us-east-1');
const env = {
  ...(process.env.CDK_DEFAULT_ACCOUNT && { account: process.env.CDK_DEFAULT_ACCOUNT }),
  region: process.env.CDK_DEFAULT_REGION ?? regiao,
};

new FundacaoStack(app, 'Fundacao', { env });

const cdpSsmParamName = contextoTexto('cdpSsmParamName', '');
const facilitatorUrlPadrao = cdpSsmParamName
  ? 'https://api.cdp.coinbase.com/platform/v2/x402'
  : 'https://x402.org/facilitator';

const sellerPayTo = contextoTexto('sellerPayTo', '0x0000000000000000000000000000000000000001');

new SellerStack(app, 'SellerStack', {
  env,
  sellerPayTo,
  facilitatorUrl: contextoTexto('facilitatorUrl', facilitatorUrlPadrao),
  x402Network: contextoTexto('x402Network', 'eip155:84532'),
  ...(cdpSsmParamName ? { cdpSsmParamName } : {}),
});

const principalDev = contextoTexto('principalDev', '');

const carteiraStack = new CarteiraStack(app, 'CarteiraStack', {
  env,
  ...(principalDev ? { principalDev } : {}),
});

new BuyerStack(app, 'BuyerStack', {
  env,
  pagamentoRole: carteiraStack.pagamentoRole,
  sellerApiUrl: contextoTexto(
    'sellerApiUrl',
    'https://eq7ubo4lnk.execute-api.us-east-1.amazonaws.com',
  ),
  sellerPayTo,
  ...(contextoTexto('bedrockModelId', '')
    ? { bedrockModelId: contextoTexto('bedrockModelId', '') }
    : {}),
  ...(contextoTexto('corsOrigins', '')
    ? {
        corsOrigins: contextoTexto('corsOrigins', '')
          .split(',')
          .map((s) => s.trim()),
      }
    : {}),
});

// cdk-nag v3 roda como plugin de validação do CDK: achados não justificados falham o `cdk synth`.
Validations.of(app).addPlugins(new AwsSolutionsChecks(app, { verbose: true }));
