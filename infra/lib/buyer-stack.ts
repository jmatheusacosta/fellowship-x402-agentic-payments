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
import { HttpUserPoolAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Architecture, Runtime } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import type { Construct } from 'constructs';

export interface BuyerStackProps extends StackProps {
  pagamentoRole: iam.IRole;
  sellerApiUrl: string;
  sellerPayTo: string;
  buyerKmsKeyId?: string;
  bedrockModelId?: string;
  tetoPadraoUsdc?: string;
  tetoMaximoUsdc?: string;
  corsOrigins?: string[];
}

export class BuyerStack extends Stack {
  public readonly userPool: cognito.UserPool;
  public readonly userPoolClient: cognito.UserPoolClient;
  public readonly tabelaTarefas: dynamodb.Table;
  public readonly apiFn: NodejsFunction;
  public readonly workerFn: NodejsFunction;
  public readonly apiUrlOutput: CfnOutput;
  public readonly userPoolIdOutput: CfnOutput;
  public readonly userPoolClientIdOutput: CfnOutput;

  constructor(scope: Construct, id: string, props: BuyerStackProps) {
    super(scope, id, props);
    Tags.of(this).add('Projeto', 'x402-agentic-payments');

    const buyerKmsKeyId = props.buyerKmsKeyId ?? 'alias/buyer-carteira';
    const bedrockModelId = props.bedrockModelId ?? 'us.anthropic.claude-haiku-4-5-20251001-v1:0';
    const tetoPadraoUsdc = props.tetoPadraoUsdc ?? '0.05';
    const tetoMaximoUsdc = props.tetoMaximoUsdc ?? '0.05';
    const corsOrigins = props.corsOrigins ?? ['http://localhost:5173'];

    // Cognito User Pool: somente por convite (selfSignUpEnabled: false), login por e-mail.
    this.userPool = new cognito.UserPool(this, 'BuyerUserPool', {
      selfSignUpEnabled: false,
      signInAliases: { email: true },
      autoVerify: { email: true },
      passwordPolicy: {
        minLength: 12,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: true,
      },
      mfa: cognito.Mfa.OPTIONAL,
      mfaSecondFactor: { sms: false, otp: true },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      removalPolicy: RemovalPolicy.DESTROY,
      userInvitation: {
        emailSubject: 'Convite de acesso — Comprador x402',
        emailBody:
          'Você foi convidado para acessar o agente comprador x402. Seu usuário é {username} e sua senha temporária é {####}. Será solicitada a troca no primeiro login.',
      },
    });

    Validations.of(this.userPool).acknowledge({
      id: 'AwsSolutions-COG2',
      reason:
        'MFA TOTP opcional habilitado para convidados do ambiente de demonstração sem bloquear automação de CLI.',
    });
    Validations.of(this.userPool).acknowledge({
      id: 'AwsSolutions-COG8',
      reason:
        'Cognito Plus tier tem custo adicional por usuário; o ambiente de demonstração usa convite fechado e senha forte.',
    });

    this.userPoolClient = this.userPool.addClient('BuyerWebClient', {
      generateSecret: false,
      authFlows: {
        userSrp: true,
        userPassword: true,
      },
      accessTokenValidity: Duration.hours(1),
      idTokenValidity: Duration.hours(1),
      refreshTokenValidity: Duration.days(7),
    });

    // Tabela única Tarefas (META, RESERVA#, EVENTO#) com GSI1 por donoSub.
    this.tabelaTarefas = new dynamodb.Table(this, 'TarefasTable', {
      partitionKey: { name: 'PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'SK', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    this.tabelaTarefas.addGlobalSecondaryIndex({
      indexName: 'GSI1',
      partitionKey: { name: 'GSI1PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'GSI1SK', type: dynamodb.AttributeType.STRING },
    });

    const bundlingComum = {
      format: OutputFormat.ESM,
      minify: true,
      sourceMap: true,
      mainFields: ['module', 'main'],
      banner:
        "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
    };

    const logGroupWorker = new LogGroup(this, 'BuyerWorkerLogs', {
      retention: RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    // Worker assíncrono: único autorizado a usar PagamentoRole (kms:Sign).
    this.workerFn = new NodejsFunction(this, 'BuyerWorkerFn', {
      entry: path.resolve(import.meta.dirname, '../../packages/buyer/src/worker/lambda.ts'),
      handler: 'handler',
      runtime: Runtime.NODEJS_26_X,
      architecture: Architecture.ARM_64,
      memorySize: 512,
      timeout: Duration.minutes(5),
      reservedConcurrentExecutions: 5,
      role: props.pagamentoRole,
      logGroup: logGroupWorker,
      bundling: bundlingComum,
      environment: {
        TAREFAS_TABLE_NAME: this.tabelaTarefas.tableName,
        SELLER_API_URL: props.sellerApiUrl,
        SELLER_PAY_TO: props.sellerPayTo,
        BUYER_KMS_KEY_ID: buyerKmsKeyId,
        BEDROCK_MODEL_ID: bedrockModelId,
      },
    });

    // Policy criada na própria BuyerStack e anexada à PagamentoRole (evita ciclo entre stacks).
    const workerPolicy = new iam.Policy(this, 'BuyerWorkerPolicy', {
      roles: [props.pagamentoRole],
      statements: [
        new iam.PolicyStatement({
          sid: 'DynamoTarefasWorker',
          actions: [
            'dynamodb:GetItem',
            'dynamodb:PutItem',
            'dynamodb:UpdateItem',
            'dynamodb:Query',
            'dynamodb:ConditionCheckItem',
          ],
          resources: [this.tabelaTarefas.tableArn, `${this.tabelaTarefas.tableArn}/index/GSI1`],
        }),
        new iam.PolicyStatement({
          sid: 'BedrockConverseWorker',
          actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
          resources: [
            'arn:aws:bedrock:*::foundation-model/*',
            this.formatArn({
              service: 'bedrock',
              resource: 'inference-profile',
              resourceName: bedrockModelId,
            }),
          ],
        }),
      ],
    });

    Validations.of(workerPolicy).acknowledge({
      id: 'AwsSolutions-IAM5',
      reason:
        'Perfis de inferência cross-region do Bedrock (us.*) roteiam para foundation models em múltiplas regiões dos EUA.',
    });

    const logGroupApiFn = new LogGroup(this, 'BuyerApiFnLogs', {
      retention: RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    // Lambda da API: sem permissão de KMS; apenas DynamoDB + InvokeFunction no worker.
    this.apiFn = new NodejsFunction(this, 'BuyerApiFn', {
      entry: path.resolve(import.meta.dirname, '../../packages/buyer/src/api/lambda.ts'),
      handler: 'handler',
      runtime: Runtime.NODEJS_26_X,
      architecture: Architecture.ARM_64,
      memorySize: 512,
      timeout: Duration.seconds(15),
      logGroup: logGroupApiFn,
      bundling: bundlingComum,
      environment: {
        TAREFAS_TABLE_NAME: this.tabelaTarefas.tableName,
        COGNITO_USER_POOL_ID: this.userPool.userPoolId,
        COGNITO_CLIENT_ID: this.userPoolClient.userPoolClientId,
        WORKER_FUNCTION_NAME: this.workerFn.functionName,
        SELLER_API_URL: props.sellerApiUrl,
        TETO_PADRAO_USDC: tetoPadraoUsdc,
        TETO_MAXIMO_USDC: tetoMaximoUsdc,
        CORS_ORIGINS: corsOrigins.join(','),
      },
    });

    this.apiFn.addToRolePolicy(
      new iam.PolicyStatement({
        sid: 'DynamoTarefasApi',
        actions: ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query'],
        resources: [this.tabelaTarefas.tableArn, `${this.tabelaTarefas.tableArn}/index/GSI1`],
      }),
    );
    this.apiFn.addToRolePolicy(
      new iam.PolicyStatement({
        sid: 'InvocarWorkerAssincrono',
        actions: ['lambda:InvokeFunction'],
        resources: [this.workerFn.functionArn],
      }),
    );

    if (this.apiFn.role) {
      Validations.of(this.apiFn.role).acknowledge({
        id: 'AwsSolutions-IAM4',
        reason:
          'AWSLambdaBasicExecutionRole é a política gerenciada padrão mínima para logs do CloudWatch da Lambda.',
      });
    }

    const authorizer = new HttpUserPoolAuthorizer('BuyerCognitoAuthorizer', this.userPool, {
      userPoolClients: [this.userPoolClient],
    });

    const logGroupHttpApi = new LogGroup(this, 'BuyerHttpApiAccessLogs', {
      retention: RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    const httpApi = new HttpApi(this, 'BuyerHttpApi', {
      defaultAuthorizer: authorizer,
      corsPreflight: {
        allowOrigins: corsOrigins,
        allowMethods: [CorsHttpMethod.GET, CorsHttpMethod.POST, CorsHttpMethod.OPTIONS],
        allowHeaders: ['Authorization', 'Content-Type'],
      },
    });

    const defaultStage = httpApi.defaultStage?.node.defaultChild as CfnStage | undefined;
    if (defaultStage) {
      defaultStage.accessLogSettings = {
        destinationArn: logGroupHttpApi.logGroupArn,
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
        throttlingBurstLimit: 20,
        throttlingRateLimit: 10,
      };
    }

    const integracaoApi = new HttpLambdaIntegration('BuyerApiIntegration', this.apiFn);
    httpApi.addRoutes({
      path: '/tarefas',
      methods: [HttpMethod.GET, HttpMethod.POST],
      integration: integracaoApi,
    });
    httpApi.addRoutes({
      path: '/tarefas/{id}',
      methods: [HttpMethod.GET],
      integration: integracaoApi,
    });
    httpApi.addRoutes({
      path: '/config',
      methods: [HttpMethod.GET],
      integration: integracaoApi,
    });

    this.apiUrlOutput = new CfnOutput(this, 'BuyerApiUrl', {
      value: httpApi.apiEndpoint,
      description: 'URL da API autenticada do buyer',
    });
    this.userPoolIdOutput = new CfnOutput(this, 'UserPoolId', {
      value: this.userPool.userPoolId,
      description: 'ID do User Pool Cognito (somente por convite)',
    });
    this.userPoolClientIdOutput = new CfnOutput(this, 'UserPoolClientId', {
      value: this.userPoolClient.userPoolClientId,
      description: 'ID do App Client público (sem secret) do Cognito',
    });
  }
}
