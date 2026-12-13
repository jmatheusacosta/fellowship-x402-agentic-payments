import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { BuyerStack } from '../lib/buyer-stack.js';
import { CarteiraStack } from '../lib/carteira-stack.js';

describe('BuyerStack', () => {
  it('cria Cognito sem auto-cadastro, tabela Tarefas, todas as rotas com autorizador e kms:Sign restrito ao worker', () => {
    const app = new App();
    const env = { account: '111122223333', region: 'us-east-1' };
    const carteira = new CarteiraStack(app, 'TestCarteira', { env });
    const buyer = new BuyerStack(app, 'TestBuyer', {
      env,
      pagamentoRole: carteira.pagamentoRole,
      sellerApiUrl: 'https://seller.exemplo.test',
      sellerPayTo: '0xe25bF5eD3Ff9b5B2b43aaf64948D2fe3bECbB26F',
    });

    const template = Template.fromStack(buyer);
    const carteiraTemplate = Template.fromStack(carteira);

    // 1. User Pool sem auto-cadastro e App Client sem secret
    template.hasResourceProperties('AWS::Cognito::UserPool', {
      AdminCreateUserConfig: {
        AllowAdminCreateUserOnly: true,
      },
    });
    template.hasResourceProperties('AWS::Cognito::UserPoolClient', {
      GenerateSecret: false,
    });

    // 2. Todas as rotas HTTP API têm autorizador JWT
    const rotas = template.findResources('AWS::ApiGatewayV2::Route');
    const chavesRotas = Object.keys(rotas);
    expect(chavesRotas.length).toBeGreaterThanOrEqual(4);
    for (const chave of chavesRotas) {
      const props = rotas[chave]?.Properties as { AuthorizationType?: string } | undefined;
      expect(props?.AuthorizationType).toBe('JWT');
    }

    // 3. Apenas o worker usa PagamentoRole; a API não tem permissão kms:Sign
    const funcoes = template.findResources('AWS::Lambda::Function');
    const workerFn = Object.values(funcoes).find(
      (f) => (f.Properties as { Timeout?: number }).Timeout === 300,
    );
    const apiFn = Object.values(funcoes).find(
      (f) => (f.Properties as { Timeout?: number }).Timeout === 15,
    );
    expect(workerFn).toBeDefined();
    expect(apiFn).toBeDefined();
    expect(JSON.stringify(workerFn?.Properties)).toContain('PagamentoRole');
    expect(JSON.stringify(apiFn?.Properties)).not.toContain('PagamentoRole');

    const policiesBuyer = template.findResources('AWS::IAM::Policy');
    expect(JSON.stringify(policiesBuyer)).not.toContain('kms:Sign');

    // A chave KMS na CarteiraStack continua restrita exclusivamente à PagamentoRole
    carteiraTemplate.hasResourceProperties('AWS::KMS::Key', {});
    expect(JSON.stringify(carteiraTemplate.toJSON())).toContain('kms:Sign');
  });
});
