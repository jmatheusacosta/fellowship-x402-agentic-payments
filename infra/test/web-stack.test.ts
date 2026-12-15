import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { WebStack } from '../lib/web-stack.js';

describe('WebStack', () => {
  it('cria bucket S3 privado, CloudFront com OAC, fallback SPA, CSP e output WebUrl', () => {
    const app = new App();
    const stack = new WebStack(app, 'TestWeb', {
      env: { account: '111122223333', region: 'us-east-1' },
      buyerApiUrl: 'https://buyer.exemplo.test',
      sellerUrl: 'https://seller.exemplo.test',
      userPoolId: 'us-east-1_abc',
      userPoolClientId: 'client-123',
    });

    const template = Template.fromStack(stack);

    template.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
    });

    template.hasResourceProperties('AWS::CloudFront::OriginAccessControl', {});
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: {
        DefaultRootObject: 'index.html',
      },
    });

    const json = JSON.stringify(template.toJSON());
    expect(json).toContain('https://buyer.exemplo.test');
    expect(json).toContain('https://seller.exemplo.test');
    expect(json).toContain('cognito-idp.us-east-1.amazonaws.com');
    template.hasOutput('WebUrl', {});
  });
});
