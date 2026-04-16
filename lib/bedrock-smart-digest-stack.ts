import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as scheduler from 'aws-cdk-lib/aws-scheduler';
import { Construct } from 'constructs';
import * as path from 'path';
import { RECIPIENT_EMAIL, SENDER_EMAIL, SCHEDULE_CRON } from '../config/app-config';
import { INTERESTS } from '../config/interests';
import { DigestStateMachine } from './statemachine/digest-state-machine';

export class BedrockSmartDigestStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const dedupeTable = new dynamodb.Table(this, 'DedupeTable', {
      tableName:           'bedrock-smart-digest-dedupe',
      partitionKey:        { name: 'url', type: dynamodb.AttributeType.STRING },
      billingMode:         dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'ttl',
      removalPolicy:       cdk.RemovalPolicy.DESTROY,
    });
    (dedupeTable.node.defaultChild as dynamodb.CfnTable).overrideLogicalId('DedupeTable');

    const sharedLambdaProps = {
      runtime:      lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      bundling:     { minify: true, sourceMap: false },
    } as const;

    const fetcherFn = new NodejsFunction(this, 'FetcherFn', {
      ...sharedLambdaProps,
      entry:       path.join(__dirname, 'lambdas/fetcher/index.ts'),
      handler:     'handler',
      timeout:     cdk.Duration.seconds(60),
      memorySize:  256,
      environment: { DEDUPE_TABLE: dedupeTable.tableName },
    });
    (fetcherFn.node.defaultChild as lambda.CfnFunction).overrideLogicalId('FetcherFn');
    dedupeTable.grantReadWriteData(fetcherFn);

    const summarizerFn = new NodejsFunction(this, 'SummarizerFn', {
      ...sharedLambdaProps,
      entry:      path.join(__dirname, 'lambdas/summarizer/index.ts'),
      handler:    'handler',
      timeout:    cdk.Duration.seconds(60),
      memorySize: 256,
    });
    (summarizerFn.node.defaultChild as lambda.CfnFunction).overrideLogicalId('SummarizerFn');
    summarizerFn.addToRolePolicy(new iam.PolicyStatement({
      actions:   ['bedrock:InvokeModel'],
      resources: ['*'],
    }));

    const mailerFn = new NodejsFunction(this, 'MailerFn', {
      ...sharedLambdaProps,
      entry:       path.join(__dirname, 'lambdas/mailer/index.ts'),
      handler:     'handler',
      timeout:     cdk.Duration.seconds(30),
      memorySize:  128,
      environment: { SENDER_EMAIL },
    });
    (mailerFn.node.defaultChild as lambda.CfnFunction).overrideLogicalId('MailerFn');
    mailerFn.addToRolePolicy(new iam.PolicyStatement({
      actions:   ['ses:SendEmail', 'ses:SendRawEmail'],
      resources: ['*'],
    }));

    const { stateMachine } = new DigestStateMachine(this, 'DigestSF', {
      fetcherFn,
      summarizerFn,
      mailerFn,
      recipientEmail: RECIPIENT_EMAIL,
    });

    const schedulerRole = new iam.Role(this, 'SchedulerRole', {
      assumedBy: new iam.ServicePrincipal('scheduler.amazonaws.com'),
      inlinePolicies: {
        StartExecution: new iam.PolicyDocument({
          statements: [new iam.PolicyStatement({
            actions:   ['states:StartExecution'],
            resources: [stateMachine.stateMachineArn],
          })],
        }),
      },
    });

    const dailySchedule = new scheduler.CfnSchedule(this, 'DailySchedule', {
      name:                       'bedrock-smart-digest-daily',
      scheduleExpression:         SCHEDULE_CRON,
      scheduleExpressionTimezone: 'America/Argentina/Buenos_Aires',
      flexibleTimeWindow:         { mode: 'OFF' },
      target: {
        arn:     stateMachine.stateMachineArn,
        roleArn: schedulerRole.roleArn,
        input:   JSON.stringify({ interests: INTERESTS, recipientEmail: RECIPIENT_EMAIL }),
      },
    });
    dailySchedule.overrideLogicalId('DailySchedule');

    new cdk.CfnOutput(this, 'StateMachineArn', { value: stateMachine.stateMachineArn });
    new cdk.CfnOutput(this, 'DedupeTableName', { value: dedupeTable.tableName });
  }
}
