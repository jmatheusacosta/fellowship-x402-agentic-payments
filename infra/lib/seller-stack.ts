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
import { CorsHttpMethod, HttpApi, HttpMethod, type CfnStage } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { Architecture, Runtime } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import type { Construct } from 'constructs';

export interface SellerStackProps extends StackProps {
  sellerPayTo: string;
  facilitatorUrl: string;
  x402Network: string;
  /** Nome de parâmetro SSM SecureString (ex.: `/x402/seller/cdp-credentials`) com credenciais CDP. */
  cdpSsmParamName?: string;
}

export class SellerStack extends Stack {
  public readonly apiUrlOutput: CfnOutput;

  constructor(scope: Construct, id: string, props: SellerStackProps) {
    super(scope, id, props);
    Tags.of(this).add('Projeto', 'x402-agentic-payments');

    const logGroupLambda = new LogGroup(this, 'SellerLambdaLogs', {
      retention: RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    const fn = new NodejsFunction(this, 'SellerFn', {
      entry: path.resolve(import.meta.dirname, '../../packages/seller/src/lambda.ts'),
      handler: 'handler',
      runtime: Runtime.NODEJS_26_X,
      architecture: Architecture.ARM_64,
      memorySize: 512,
      timeout: Duration.seconds(15),
      logGroup: logGroupLambda,
      bundling: {
        format: OutputFormat.ESM,
        minify: true,
        sourceMap: true,
        mainFields: ['module', 'main'],
        banner:
          "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
      },
      environment: {
        SELLER_PAY_TO: props.sellerPayTo,
        X402_FACILITATOR_URL: props.facilitatorUrl,
        X402_NETWORK: props.x402Network,
        ...(props.cdpSsmParamName ? { CDP_SSM_PARAM_NAME: props.cdpSsmParamName } : {}),
      },
    });

    if (props.cdpSsmParamName) {
      if (!props.cdpSsmParamName.startsWith('/')) {
        throw new Error('cdpSsmParamName deve começar com "/" (ex.: /x402/seller/cdp-credentials)');
      }
      fn.addToRolePolicy(
        new PolicyStatement({
          actions: ['ssm:GetParameter'],
          resources: [
            this.formatArn({
              service: 'ssm',
              resource: 'parameter',
              resourceName: props.cdpSsmParamName.slice(1),
            }),
          ],
        }),
      );
    }

    // A role padrão da Lambda usa AWSLambdaBasicExecutionRole apenas para gravar logs no CloudWatch.
    if (fn.role) {
      Validations.of(fn.role).acknowledge({
        id: 'AwsSolutions-IAM4',
        reason:
          'AWSLambdaBasicExecutionRole é a política gerenciada padrão mínima para logs do CloudWatch da Lambda.',
      });
    }

    const logGroupApi = new LogGroup(this, 'SellerApiAccessLogs', {
      retention: RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    const api = new HttpApi(this, 'SellerHttpApi', {
      corsPreflight: {
        allowOrigins: ['*'],
        allowMethods: [CorsHttpMethod.GET, CorsHttpMethod.POST, CorsHttpMethod.OPTIONS],
        allowHeaders: ['Content-Type', 'PAYMENT-SIGNATURE', 'Authorization'],
        exposeHeaders: ['PAYMENT-REQUIRED', 'PAYMENT-RESPONSE'],
      },
    });

    const defaultStage = api.defaultStage?.node.defaultChild as CfnStage | undefined;
    if (defaultStage) {
      defaultStage.accessLogSettings = {
        destinationArn: logGroupApi.logGroupArn,
        format: JSON.stringify({
          requestId: '$context.requestId',
          ip: '$context.identity.sourceIp',
          requestTime: '$context.requestTime',
          httpMethod: '$context.httpMethod',
          routeKey: '$context.routeKey',
          status: '$context.status',
          protocol: '$context.protocol',
          responseLength: '$context.responseLength',
        }),
      };
      defaultStage.defaultRouteSettings = {
        throttlingBurstLimit: 50,
        throttlingRateLimit: 25,
      };
    }

    const integracao = new HttpLambdaIntegration('SellerLambdaIntegration', fn);
    const rotas = api.addRoutes({
      path: '/{proxy+}',
      methods: [HttpMethod.ANY],
      integration: integracao,
    });

    // Rotas do seller são públicas por design: a autenticação/cobrança é feita via protocolo x402 (HTTP 402).
    for (const rota of rotas) {
      Validations.of(rota).acknowledge({
        id: 'AwsSolutions-APIG4',
        reason:
          'API pública do vendedor protegida por pagamento x402 (HTTP 402), sem login de usuário.',
      });
    }

    this.apiUrlOutput = new CfnOutput(this, 'SellerApiUrl', {
      value: api.apiEndpoint,
      description: 'URL base pública da API do seller (x402 v2)',
    });
  }
}
