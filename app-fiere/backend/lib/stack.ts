import * as fs from 'node:fs';
import * as path from 'node:path';
import * as cdk from 'aws-cdk-lib';
import * as apigw from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpJwtAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { SqsEventSource } from 'aws-cdk-lib/aws-lambda-event-sources';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import * as secrets from 'aws-cdk-lib/aws-secretsmanager';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import type { Construct } from 'constructs';

const ROOT = path.join(__dirname, '..', '..');
const APP_VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'mobile', 'app.json'), 'utf8')).expo.version as string;

export class AppFiereStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);
    const ctx = (k: string) => this.node.tryGetContext(k);
    const tenantId: string = ctx('entraTenantId');
    const clientId: string = ctx('entraClientId');

    // ---------- Dati ----------
    const contacts = new dynamodb.Table(this, 'Contacts', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      removalPolicy: cdk.RemovalPolicy.RETAIN,
      deletionProtection: true,
    });
    contacts.addGlobalSecondaryIndex({
      indexName: 'byOwner',
      partitionKey: { name: 'ownerEmail', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'serverUpdatedAt', type: dynamodb.AttributeType.STRING },
    });
    const meta = new dynamodb.Table(this, 'Meta', {
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // Credenziali Vtiger: dopo il primo deploy si compilano dalla console AWS (Secrets Manager).
    const vtigerSecret = new secrets.Secret(this, 'VtigerCredentials', {
      secretName: 'app-fiere/vtiger',
      description: 'URL, utente e access key Vtiger usati per scrivere in Schedafiera',
      secretObjectValue: {
        url: cdk.SecretValue.unsafePlainText('https://crm.morettiforni.com/vtigercrm'),
        username: cdk.SecretValue.unsafePlainText('app.fiere'),
        accessKey: cdk.SecretValue.unsafePlainText('DA-COMPILARE'),
      },
    });

    const dlq = new sqs.Queue(this, 'SyncDLQ', { retentionPeriod: cdk.Duration.days(14) });
    const queue = new sqs.Queue(this, 'SyncQueue', {
      visibilityTimeout: cdk.Duration.minutes(3),
      deadLetterQueue: { queue: dlq, maxReceiveCount: 5 },
    });

    // ---------- Rete: IP fisso verso Vtiger ----------
    // La funzione che chiama Vtiger esce da un NAT con IP pubblico fisso, da autorizzare nel firewall del server.
    let vpcProps: Partial<lambda.FunctionProps> = {};
    if (ctx('fixedEgressIp') !== false && ctx('fixedEgressIp') !== 'false') {
      const eip = new ec2.CfnEIP(this, 'VtigerEgressIp', { tags: [{ key: 'Name', value: 'app-fiere-vtiger' }] });
      const vpc = new ec2.Vpc(this, 'Vpc', {
        maxAzs: 1,
        natGateways: 1,
        natGatewayProvider: ec2.NatProvider.gateway({ eipAllocationIds: [eip.attrAllocationId] }),
        subnetConfiguration: [
          { name: 'public', subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24 },
          { name: 'lambda', subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS, cidrMask: 24 },
        ],
      });
      vpc.addGatewayEndpoint('DynamoDb', { service: ec2.GatewayVpcEndpointAwsService.DYNAMODB });
      vpcProps = { vpc, vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS } };
      new cdk.CfnOutput(this, 'VtigerEgressIpAddress', {
        value: eip.attrPublicIp,
        description: 'IP da autorizzare nel firewall del server Vtiger',
      });
    }

    const common = {
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      projectRoot: ROOT,
      depsLockFilePath: path.join(ROOT, 'package-lock.json'),
      bundling: { minify: true, sourceMap: true, target: 'node22' },
      environment: {
        CONTACTS_TABLE: contacts.tableName,
        META_TABLE: meta.tableName,
        NODE_OPTIONS: '--enable-source-maps',
        APP_VERSION,
      },
    };

    // ---------- Funzione verso Vtiger ----------
    const worker = new NodejsFunction(this, 'CrmWorker', {
      ...common,
      ...vpcProps,
      entry: path.join(__dirname, '..', 'src', 'worker.ts'),
      timeout: cdk.Duration.seconds(30),
      logGroup: new logs.LogGroup(this, 'CrmWorkerLogs', { retention: logs.RetentionDays.SIX_MONTHS }),
      environment: {
        ...common.environment,
        VTIGER_SECRET_ARN: vtigerSecret.secretArn,
        RIFERIMENTO_TEMPLATE: String(ctx('riferimentoTemplate') ?? ''),
        CAMPAIGN_WHERE: String(ctx('campaignWhere') ?? ''),
        NEW_CAMPAIGN_TYPE: String(ctx('newCampaignType') ?? ''),
      },
    });
    contacts.grantReadWriteData(worker);
    meta.grantReadWriteData(worker);
    vtigerSecret.grantRead(worker);
    worker.addEventSource(new SqsEventSource(queue, { batchSize: 5, reportBatchItemFailures: true, maxConcurrency: 2 }));
    new events.Rule(this, 'RefreshCrmConfig', {
      schedule: events.Schedule.rate(cdk.Duration.minutes(30)),
      targets: [new targets.LambdaFunction(worker, { event: events.RuleTargetInput.fromObject({ action: 'refreshConfig' }) })],
    });

    // ---------- Sito web (pannello admin + versione web dell'app) ----------
    const webBucket = new s3.Bucket(this, 'WebBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });
    const distribution = new cloudfront.Distribution(this, 'Web', {
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(webBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      },
      defaultRootObject: 'index.html',
      errorResponses: [403, 404].map((httpStatus) => ({ httpStatus, responseHttpStatus: 200, responsePagePath: '/index.html' })),
    });
    const webDist = path.join(ROOT, 'mobile', 'dist');
    if (fs.existsSync(path.join(webDist, 'index.html'))) {
      new s3deploy.BucketDeployment(this, 'WebDeploy', {
        destinationBucket: webBucket,
        sources: [s3deploy.Source.asset(webDist)],
        distribution,
      });
    }
    const webUrl = `https://${distribution.distributionDomainName}`;

    // ---------- API ----------
    const apiFn = new NodejsFunction(this, 'Api', {
      ...common,
      entry: path.join(__dirname, '..', 'src', 'api.ts'),
      timeout: cdk.Duration.seconds(29),
      logGroup: new logs.LogGroup(this, 'ApiLogs', { retention: logs.RetentionDays.SIX_MONTHS }),
      environment: { ...common.environment, SYNC_QUEUE_URL: queue.queueUrl, WORKER_FUNCTION: worker.functionName },
    });
    contacts.grantReadWriteData(apiFn);
    meta.grantReadData(apiFn);
    queue.grantSendMessages(apiFn);
    worker.grantInvoke(apiFn);

    const authorizer = new HttpJwtAuthorizer('Entra', `https://login.microsoftonline.com/${tenantId}/v2.0`, {
      jwtAudience: [clientId, `api://${clientId}`],
    });
    const httpApi = new apigw.HttpApi(this, 'HttpApi', {
      corsPreflight: {
        allowOrigins: [webUrl, ...((ctx('devOrigins') as string[]) ?? [])],
        allowMethods: [apigw.CorsHttpMethod.ANY],
        allowHeaders: ['authorization', 'content-type'],
        maxAge: cdk.Duration.hours(1),
      },
    });
    const integration = new HttpLambdaIntegration('ApiIntegration', apiFn);
    const routes: [string, apigw.HttpMethod][] = [
      ['/me', apigw.HttpMethod.GET],
      ['/config', apigw.HttpMethod.GET],
      ['/contacts', apigw.HttpMethod.GET],
      ['/contacts/{id}', apigw.HttpMethod.PUT],
      ['/contacts/{id}', apigw.HttpMethod.DELETE],
      ['/admin/contacts', apigw.HttpMethod.GET],
      ['/admin/stats', apigw.HttpMethod.GET],
      ['/admin/export', apigw.HttpMethod.GET],
      ['/admin/contacts/{id}/resync', apigw.HttpMethod.POST],
      ['/admin/refresh-config', apigw.HttpMethod.POST],
      ['/admin/fairs', apigw.HttpMethod.POST],
      ['/admin/fairs/{id}', apigw.HttpMethod.PUT],
    ];
    for (const [p, m] of routes) httpApi.addRoutes({ path: p, methods: [m], integration, authorizer });
    httpApi.defaultStage?.node.defaultChild && (httpApi.defaultStage.node.defaultChild as apigw.CfnStage).addPropertyOverride(
      'DefaultRouteSettings', { ThrottlingBurstLimit: 50, ThrottlingRateLimit: 20 });

    new cdk.CfnOutput(this, 'ApiUrl', { value: httpApi.apiEndpoint });
    new cdk.CfnOutput(this, 'WebUrl', { value: webUrl });
    new cdk.CfnOutput(this, 'VtigerSecretName', { value: vtigerSecret.secretName });
    new cdk.CfnOutput(this, 'SyncDeadLetterQueue', { value: dlq.queueName, description: 'Schede che Vtiger ha rifiutato 5 volte' });
  }
}
