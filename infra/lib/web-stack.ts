import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  CfnOutput,
  Duration,
  RemovalPolicy,
  Stack,
  Tags,
  Validations,
  type StackProps,
} from 'aws-cdk-lib';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import type { Construct } from 'constructs';

export interface WebStackProps extends StackProps {
  buyerApiUrl: string;
  sellerUrl: string;
  userPoolId: string;
  userPoolClientId: string;
  distDir?: string;
}

export class WebStack extends Stack {
  public readonly bucket: s3.Bucket;
  public readonly distribution: cloudfront.Distribution;
  public readonly webUrlOutput: CfnOutput;

  constructor(scope: Construct, id: string, props: WebStackProps) {
    super(scope, id, props);
    Tags.of(this).add('Projeto', 'x402-agentic-payments');

    const regiao = this.region;

    this.bucket = new s3.Bucket(this, 'WebBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      encryption: s3.BucketEncryption.S3_MANAGED,
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    Validations.of(this.bucket).acknowledge({
      id: 'AwsSolutions-S1',
      reason: 'Bucket privado servido exclusivamente via CloudFront OAC; sem acesso direto S3.',
    });

    const csp = [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      `connect-src 'self' https://cognito-idp.${regiao}.amazonaws.com ${props.buyerApiUrl} ${props.sellerUrl}`,
      "img-src 'self' data:",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
    ].join('; ');

    const responseHeadersPolicy = new cloudfront.ResponseHeadersPolicy(this, 'WebSecurityHeaders', {
      securityHeadersBehavior: {
        contentSecurityPolicy: { contentSecurityPolicy: csp, override: true },
        strictTransportSecurity: {
          accessControlMaxAge: Duration.days(365),
          includeSubdomains: true,
          override: true,
        },
        contentTypeOptions: { override: true },
        frameOptions: { frameOption: cloudfront.HeadersFrameOption.DENY, override: true },
        referrerPolicy: {
          referrerPolicy: cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
          override: true,
        },
      },
    });

    this.distribution = new cloudfront.Distribution(this, 'WebDistribution', {
      defaultRootObject: 'index.html',
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(this.bucket as s3.IBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        responseHeadersPolicy,
      },
      errorResponses: [
        {
          httpStatus: 403,
          responseHttpStatus: 200,
          responsePagePath: '/index.html',
          ttl: Duration.seconds(0),
        },
        {
          httpStatus: 404,
          responseHttpStatus: 200,
          responsePagePath: '/index.html',
          ttl: Duration.seconds(0),
        },
      ],
    });

    Validations.of(this.distribution).acknowledge({
      id: 'AwsSolutions-CFR1',
      reason: 'Aplicação web de demonstração sem restrição geográfica.',
    });
    Validations.of(this.distribution).acknowledge({
      id: 'AwsSolutions-CFR2',
      reason: 'WAF gerenciado tem custo fixo mensal; API autenticada por Cognito e com throttling.',
    });
    Validations.of(this.distribution).acknowledge({
      id: 'AwsSolutions-CFR3',
      reason: 'Access logs do CloudFront dispensados no ambiente de demonstração.',
    });
    Validations.of(this.distribution).acknowledge({
      id: 'AwsSolutions-CFR4',
      reason: 'Distribuição usa certificado padrão *.cloudfront.net em ambiente de demonstração.',
    });

    const distPath = props.distDir ?? path.resolve(import.meta.dirname, '../../packages/web/dist');
    const sources: s3deploy.ISource[] = [
      ...(fs.existsSync(distPath)
        ? [s3deploy.Source.asset(distPath)]
        : [s3deploy.Source.data('index.html', '<!doctype html><html><body></body></html>')]),
      s3deploy.Source.jsonData('config.json', {
        regiao,
        userPoolId: props.userPoolId,
        userPoolClientId: props.userPoolClientId,
        buyerApiUrl: props.buyerApiUrl,
        sellerUrl: props.sellerUrl,
      }),
    ];

    new s3deploy.BucketDeployment(this, 'WebDeploy', {
      sources,
      destinationBucket: this.bucket as s3.IBucket,
      distribution: this.distribution,
      distributionPaths: ['/*'],
    });

    // BucketDeployment cria custom resources gerenciados pelo CDK (IAM4/IAM5/L1 internos).
    Validations.of(this).acknowledge({
      id: 'AwsSolutions-IAM4',
      reason: 'Custom resource interno de s3-deployment usa AWSLambdaBasicExecutionRole.',
    });
    Validations.of(this).acknowledge({
      id: 'AwsSolutions-IAM5',
      reason:
        'Custom resource interno de s3-deployment exige permissões curinga no bucket/distribuição.',
    });
    Validations.of(this).acknowledge({
      id: 'AwsSolutions-L1',
      reason: 'Runtime gerenciado internamente pelo construct BucketDeployment do AWS CDK.',
    });

    this.webUrlOutput = new CfnOutput(this, 'WebUrl', {
      value: `https://${this.distribution.distributionDomainName}`,
      description: 'URL pública do frontend web no CloudFront',
    });
  }
}
