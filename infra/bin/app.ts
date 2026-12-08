#!/usr/bin/env node
import { App, Validations } from 'aws-cdk-lib';
import { AwsSolutionsChecks } from 'cdk-nag';
import { FundacaoStack } from '../lib/fundacao-stack.js';

const app = new App();

const regiaoContexto: unknown = app.node.tryGetContext('regiao');
const regiao =
  typeof regiaoContexto === 'string' && regiaoContexto.length > 0 ? regiaoContexto : 'us-east-1';

new FundacaoStack(app, 'Fundacao', {
  env: {
    ...(process.env.CDK_DEFAULT_ACCOUNT && { account: process.env.CDK_DEFAULT_ACCOUNT }),
    region: process.env.CDK_DEFAULT_REGION ?? regiao,
  },
});

// cdk-nag v3 roda como plugin de validação do CDK: achados não justificados falham o `cdk synth`.
Validations.of(app).addPlugins(new AwsSolutionsChecks(app, { verbose: true }));
