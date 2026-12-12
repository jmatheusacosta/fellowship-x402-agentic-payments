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
});
