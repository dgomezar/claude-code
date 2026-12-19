import * as cdk from 'aws-cdk-lib';
import { AppFiereStack } from '../lib/stack';

const app = new cdk.App();
new AppFiereStack(app, 'AppFiere', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: app.node.tryGetContext('region') ?? 'eu-south-1' },
  description: 'App Fiere: schede contatto in fiera, export CSV per Vtiger (Schedafiera)',
});
