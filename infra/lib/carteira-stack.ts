import { CfnOutput, RemovalPolicy, Stack, Tags, Validations, type StackProps } from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as kms from 'aws-cdk-lib/aws-kms';
import type { Construct } from 'constructs';

export interface CarteiraStackProps extends StackProps {
  /** ARN opcional de usuário/role local autorizado a assumir PagamentoRole para scripts de dev. */
  principalDev?: string | undefined;
}

export class CarteiraStack extends Stack {
  public readonly chaveCarteira: kms.Key;
  public readonly pagamentoRole: iam.Role;

  constructor(scope: Construct, id: string, props?: CarteiraStackProps) {
    super(scope, id, props);
    Tags.of(this).add('Projeto', 'x402-agentic-payments');

    const principalDev = props?.principalDev?.trim();
    const assumedBy: iam.IPrincipal = principalDev
      ? new iam.CompositePrincipal(
          new iam.ServicePrincipal('lambda.amazonaws.com'),
          new iam.ArnPrincipal(principalDev),
        )
      : new iam.ServicePrincipal('lambda.amazonaws.com');

    this.pagamentoRole = new iam.Role(this, 'PagamentoRole', {
      assumedBy,
      description: 'Role exclusiva autorizada a assinar autorizações EIP-3009 na carteira KMS.',
    });

    const politicaChave = new iam.PolicyDocument({
      statements: [
        // Em key policies do KMS, '*' representa exclusivamente a própria chave onde a política está anexada.
        new iam.PolicyStatement({
          // nosemgrep: cdk-iam-wildcard-resource
          sid: 'AdministracaoSemAssinatura',
          principals: [new iam.AccountRootPrincipal()],
          actions: [
            'kms:Create*',
            'kms:Describe*',
            'kms:Enable*',
            'kms:List*',
            'kms:Put*',
            'kms:Update*',
            'kms:Revoke*',
            'kms:Disable*',
            'kms:Get*',
            'kms:Delete*',
            'kms:TagResource',
            'kms:UntagResource',
            'kms:ScheduleKeyDeletion',
            'kms:CancelKeyDeletion',
          ],
          // Em key policies do KMS, '*' representa exclusivamente a própria chave onde a política está anexada.
          resources: ['*'],
        }),
        // Em key policies do KMS, '*' representa exclusivamente a própria chave onde a política está anexada.
        new iam.PolicyStatement({
          // nosemgrep: cdk-iam-wildcard-resource
          sid: 'AssinaturaApenasPagamentoRole',
          principals: [this.pagamentoRole],
          actions: ['kms:Sign', 'kms:GetPublicKey'],
          resources: ['*'],
        }),
      ],
    });

    this.chaveCarteira = new kms.Key(this, 'CarteiraKey', {
      keySpec: kms.KeySpec.ECC_SECG_P256K1,
      keyUsage: kms.KeyUsage.SIGN_VERIFY,
      alias: 'alias/buyer-carteira',
      description: 'Carteira EVM do buyer (secp256k1) — chave privada nunca sai do HSM.',
      enableKeyRotation: false,
      removalPolicy: RemovalPolicy.RETAIN,
      policy: politicaChave,
    });

    // Chaves assimétricas KMS (ECC_SECG_P256K1) não suportam rotação automática pela AWS.
    Validations.of(this.chaveCarteira).acknowledge({
      id: 'AwsSolutions-KMS5',
      reason:
        'Rotação automática do KMS não é suportada para chaves assimétricas ECC_SECG_P256K1 e mudaria o endereço EVM da carteira.',
    });

    new CfnOutput(this, 'CarteiraKeyArn', {
      value: this.chaveCarteira.keyArn,
      description: 'ARN da chave KMS secp256k1 da carteira do buyer',
    });

    new CfnOutput(this, 'PagamentoRoleArn', {
      value: this.pagamentoRole.roleArn,
      description: 'ARN da role autorizada a chamar kms:Sign e kms:GetPublicKey',
    });
  }
}
