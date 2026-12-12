import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { SellerStack } from '../lib/seller-stack.js';
import { withNag } from './helpers.js';

describe('SellerStack', () => {
  it('cria Lambda Node 26 ARM64, HTTP API sem autorizador, access logs e output SellerApiUrl', () => {
    const app = new App();
    const stack = new SellerStack(app, 'TestSellerStack', {
      env: { account: '123456789012', region: 'us-east-1' },
      sellerPayTo: '0x0000000000000000000000000000000000000042',
      facilitatorUrl: 'https://x402.org/facilitator',
      x402Network: 'eip155:84532',
    });

    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::Lambda::Function', {
      Runtime: 'nodejs26.x',
      Architectures: ['arm64'],
      MemorySize: 512,
      Timeout: 15,
      Environment: {
        Variables: {
          SELLER_PAY_TO: '0x0000000000000000000000000000000000000042',
          X402_FACILITATOR_URL: 'https://x402.org/facilitator',
          X402_NETWORK: 'eip155:84532',
        },
      },
    });

    template.hasResourceProperties('AWS::ApiGatewayV2::Api', {
      ProtocolType: 'HTTP',
      CorsConfiguration: Match.objectLike({
        ExposeHeaders: ['PAYMENT-REQUIRED', 'PAYMENT-RESPONSE'],
      }),
    });

    template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      AccessLogSettings: Match.objectLike({
        DestinationArn: Match.anyValue(),
      }),
      DefaultRouteSettings: {
        ThrottlingBurstLimit: 50,
        ThrottlingRateLimit: 25,
      },
    });

    template.hasOutput('SellerApiUrl', {});
    expect(() => withNag(app).synth()).not.toThrow();
  });

  it('concede ssm:GetParameter restrito ao parâmetro quando cdpSsmParamName é informado', () => {
    const app = new App();
    const stack = new SellerStack(app, 'TestSellerCdpStack', {
      env: { account: '123456789012', region: 'us-east-1' },
      sellerPayTo: '0x0000000000000000000000000000000000000042',
      facilitatorUrl: 'https://api.cdp.coinbase.com/platform/v2/x402',
      x402Network: 'eip155:84532',
      cdpSsmParamName: '/x402/seller/cdp-credentials',
    });

    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::Lambda::Function', {
      Environment: {
        Variables: {
          X402_FACILITATOR_URL: 'https://api.cdp.coinbase.com/platform/v2/x402',
          CDP_SSM_PARAM_NAME: '/x402/seller/cdp-credentials',
        },
      },
    });
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: 'ssm:GetParameter',
            Effect: 'Allow',
            Resource: {
              'Fn::Join': [
                '',
                [
                  'arn:',
                  { Ref: 'AWS::Partition' },
                  ':ssm:us-east-1:123456789012:parameter/x402/seller/cdp-credentials',
                ],
              ],
            },
          }),
        ]),
      },
    });
    expect(() => withNag(app).synth()).not.toThrow();
  });

  it('rejeita cdpSsmParamName que não começa com barra', () => {
    const app = new App();
    expect(
      () =>
        new SellerStack(app, 'TestSellerCdpInvalido', {
          env: { account: '123456789012', region: 'us-east-1' },
          sellerPayTo: '0x0000000000000000000000000000000000000042',
          facilitatorUrl: 'https://api.cdp.coinbase.com/platform/v2/x402',
          x402Network: 'eip155:84532',
          cdpSsmParamName: 'sem-barra',
        }),
    ).toThrow(/começar com "\/"/i);
  });
});
