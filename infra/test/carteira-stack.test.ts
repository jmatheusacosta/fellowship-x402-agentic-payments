import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { CarteiraStack } from '../lib/carteira-stack.js';
import { withNag } from './helpers.js';

describe('CarteiraStack', () => {
  it('cria chave KMS ECC_SECG_P256K1 com retenção, alias e política restrita à PagamentoRole', () => {
    const app = new App();
    const stack = new CarteiraStack(app, 'TestCarteiraStack', {
      env: { account: '123456789012', region: 'us-east-1' },
      principalDev: 'arn:aws:iam::123456789012:user/dev-local',
    });

    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::KMS::Key', {
      KeySpec: 'ECC_SECG_P256K1',
      KeyUsage: 'SIGN_VERIFY',
      EnableKeyRotation: false,
      KeyPolicy: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Sid: 'AdministracaoSemAssinatura',
            Action: Match.not(Match.arrayWith(['kms:Sign'])),
          }),
          Match.objectLike({
            Sid: 'AssinaturaApenasPagamentoRole',
            Action: ['kms:Sign', 'kms:GetPublicKey'],
          }),
        ]),
      },
    });

    template.hasResource('AWS::KMS::Key', {
      DeletionPolicy: 'Retain',
      UpdateReplacePolicy: 'Retain',
    });

    template.hasResourceProperties('AWS::KMS::Alias', {
      AliasName: 'alias/buyer-carteira',
    });

    template.hasResourceProperties('AWS::IAM::Role', {
      AssumeRolePolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Principal: { Service: 'lambda.amazonaws.com' },
          }),
          Match.objectLike({
            Principal: { AWS: 'arn:aws:iam::123456789012:user/dev-local' },
          }),
        ]),
      },
    });

    template.hasOutput('CarteiraKeyArn', {});
    template.hasOutput('PagamentoRoleArn', {});
    expect(() => withNag(app).synth()).not.toThrow();
  });
});
