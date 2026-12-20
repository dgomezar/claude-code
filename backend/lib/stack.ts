import * as fs from 'node:fs';
import * as path from 'node:path';
import * as cdk from 'aws-cdk-lib';
import * as apigw from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpJwtAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import type { Construct } from 'constructs';

const ROOT = path.join(__dirname, '..', '..');
const APP_VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'mobile', 'app.json'), 'utf8')).expo.version as string;

export class AppFiereStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);
    const ctx = (k: string) => this.node.tryGetContext(k);
    const tenantId: string = ctx('entraTenantId');
    const clientId: string = ctx('entraClientId');
    /** Mittente delle email di export (indirizzo o dominio verificato in Amazon SES). Vuoto = invio email disattivato. */
    const mailFrom: string = ctx('mailFrom') ?? '';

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
    // Fiere (pk "fair", sk = id) e altri dati di configurazione.
    const meta = new dynamodb.Table(this, 'Meta', {
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'sk', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      removalPolicy: cdk.RemovalPolicy.RETAIN,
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
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      projectRoot: ROOT,
      depsLockFilePath: path.join(ROOT, 'package-lock.json'),
      bundling: { minify: true, sourceMap: true, target: 'node22' },
      entry: path.join(__dirname, '..', 'src', 'api.ts'),
      timeout: cdk.Duration.seconds(29),
      logGroup: new logs.LogGroup(this, 'ApiLogs', { retention: logs.RetentionDays.SIX_MONTHS }),
      environment: {
        CONTACTS_TABLE: contacts.tableName,
        META_TABLE: meta.tableName,
        NODE_OPTIONS: '--enable-source-maps',
        APP_VERSION,
        ...(mailFrom ? { MAIL_FROM: mailFrom } : {}),
      },
    });
    contacts.grantReadWriteData(apiFn);
    meta.grantReadWriteData(apiFn);
    if (mailFrom) {
      apiFn.addToRolePolicy(new iam.PolicyStatement({
        actions: ['ses:SendEmail', 'ses:SendRawEmail'],
        resources: [`arn:${cdk.Aws.PARTITION}:ses:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:identity/*`],
      }));
    }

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
      ['/progress', apigw.HttpMethod.GET],
      ['/admin/users', apigw.HttpMethod.GET],
      ['/admin/goals', apigw.HttpMethod.PUT],
      ['/admin/privacy', apigw.HttpMethod.PUT],
      ['/admin/contacts', apigw.HttpMethod.GET],
      ['/admin/stats', apigw.HttpMethod.GET],
      ['/admin/export', apigw.HttpMethod.POST],
      ['/admin/fairs', apigw.HttpMethod.POST],
      ['/admin/fairs/{id}', apigw.HttpMethod.PUT],
      ['/admin/fairs/{id}', apigw.HttpMethod.DELETE],
    ];
    for (const [p, m] of routes) httpApi.addRoutes({ path: p, methods: [m], integration, authorizer });
    httpApi.defaultStage?.node.defaultChild && (httpApi.defaultStage.node.defaultChild as apigw.CfnStage).addPropertyOverride(
      'DefaultRouteSettings', { ThrottlingBurstLimit: 50, ThrottlingRateLimit: 20 });

    new cdk.CfnOutput(this, 'ApiUrl', { value: httpApi.apiEndpoint });
    new cdk.CfnOutput(this, 'WebUrl', { value: webUrl });
  }
}
