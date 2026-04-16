import * as cdk from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { BedrockSmartDigestStack } from '../lib/bedrock-smart-digest-stack';

let template: Template;

beforeAll(() => {
  const app = new cdk.App();
  const stack = new BedrockSmartDigestStack(app, 'TestStack');
  template = Template.fromStack(stack);
});

// ── DynamoDB ──────────────────────────────────────────────────────────────────

test('DynamoDB table con TTL y billing on-demand', () => {
  template.hasResourceProperties('AWS::DynamoDB::Table', {
    TableName: 'bedrock-smart-digest-dedupe',
    BillingMode: 'PAY_PER_REQUEST',
    TimeToLiveSpecification: { AttributeName: 'ttl', Enabled: true },
    KeySchema: Match.arrayWith([
      Match.objectLike({ AttributeName: 'url', KeyType: 'HASH' }),
    ]),
  });
});

// ── Lambda ────────────────────────────────────────────────────────────────────

test('tres Lambdas: Fetcher, Summarizer y Mailer', () => {
  template.resourceCountIs('AWS::Lambda::Function', 3);
});

test('Lambdas con runtime Node 22 y ARM64', () => {
  template.hasResourceProperties('AWS::Lambda::Function', {
    Runtime: 'nodejs22.x',
    Architectures: ['arm64'],
  });
});

test('Fetcher tiene acceso a DynamoDB', () => {
  template.hasResourceProperties('AWS::IAM::Policy', {
    PolicyDocument: {
      Statement: Match.arrayWith([
        Match.objectLike({
          Action: Match.arrayWith(['dynamodb:GetItem', 'dynamodb:PutItem']),
          Effect: 'Allow',
        }),
      ]),
    },
  });
});

test('Summarizer tiene permisos de Bedrock InvokeModel', () => {
  template.hasResourceProperties('AWS::IAM::Policy', {
    PolicyDocument: {
      Statement: Match.arrayWith([
        Match.objectLike({
          Action: 'bedrock:InvokeModel',
          Effect: 'Allow',
        }),
      ]),
    },
  });
});

test('Mailer tiene permisos de SES', () => {
  template.hasResourceProperties('AWS::IAM::Policy', {
    PolicyDocument: {
      Statement: Match.arrayWith([
        Match.objectLike({
          Action: Match.arrayWith(['ses:SendEmail', 'ses:SendRawEmail']),
          Effect: 'Allow',
        }),
      ]),
    },
  });
});

// ── Step Functions ────────────────────────────────────────────────────────────

test('State Machine con nombre correcto', () => {
  template.hasResourceProperties('AWS::StepFunctions::StateMachine', {
    StateMachineName: 'bedrock-smart-digest',
  });
});

// ── EventBridge Scheduler ─────────────────────────────────────────────────────

test('Scheduler diario con timezone de Argentina', () => {
  template.hasResourceProperties('AWS::Scheduler::Schedule', {
    ScheduleExpression: 'cron(0 12 * * ? *)',
    ScheduleExpressionTimezone: 'America/Argentina/Buenos_Aires',
    FlexibleTimeWindow: { Mode: 'OFF' },
  });
});

test('Scheduler apunta a la State Machine', () => {
  template.hasResourceProperties('AWS::Scheduler::Schedule', {
    Target: Match.objectLike({
      Arn: Match.objectLike({ Ref: Match.anyValue() }),
    }),
  });
});

// ── Outputs ───────────────────────────────────────────────────────────────────

test('outputs de StateMachineArn y DedupeTableName', () => {
  template.hasOutput('StateMachineArn', {});
  template.hasOutput('DedupeTableName', {});
});
