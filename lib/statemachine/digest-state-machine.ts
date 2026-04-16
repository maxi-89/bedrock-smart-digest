import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as sfn from 'aws-cdk-lib/aws-stepfunctions';
import * as tasks from 'aws-cdk-lib/aws-stepfunctions-tasks';
import { Construct } from 'constructs';

interface DigestStateMachineProps {
  fetcherFn:      lambda.IFunction;
  summarizerFn:   lambda.IFunction;
  mailerFn:       lambda.IFunction;
  recipientEmail: string;
}

export class DigestStateMachine extends Construct {
  public readonly stateMachine: sfn.StateMachine;

  constructor(scope: Construct, id: string, props: DigestStateMachineProps) {
    super(scope, id);

    const { fetcherFn, summarizerFn, mailerFn } = props;

    const skipInterest = new sfn.Pass(this, 'SkipInterest', {
      parameters: {
        'name.$':   '$$.Map.Item.Value.name',
        'label.$':  '$$.Map.Item.Value.label',
        maxItems:   5,
        candidates: [],
      },
    });

    const fetchTask = new tasks.LambdaInvoke(this, 'FetchNews', {
      lambdaFunction: fetcherFn,
      outputPath:     '$.Payload',
    });
    fetchTask
      .addRetry({
        errors:      ['Lambda.ServiceException', 'Lambda.AWSLambdaException', 'States.TaskFailed'],
        maxAttempts: 2,
        interval:    cdk.Duration.seconds(3),
        backoffRate: 2,
      })
      .addCatch(skipInterest, {
        errors:     ['States.ALL'],
        resultPath: sfn.JsonPath.DISCARD,
      });

    const mapState = new sfn.Map(this, 'ProcessInterests', {
      itemsPath:      sfn.JsonPath.stringAt('$.interests'),
      resultPath:     '$.digestResults',
      maxConcurrency: 4,
    });
    mapState.itemProcessor(fetchTask);

    // Summarizer Lambda calls Bedrock internally — no URL explosion in SF
    const summarizeTask = new tasks.LambdaInvoke(this, 'SummarizeDigest', {
      lambdaFunction: summarizerFn,
      payload: sfn.TaskInput.fromObject({
        'digestResults.$': '$.digestResults',
      }),
      resultSelector: { 'categories.$': '$.Payload' },
      resultPath:     '$.summary',
    });
    summarizeTask.addRetry({
      errors:      ['Lambda.ServiceException', 'Lambda.AWSLambdaException', 'States.TaskFailed'],
      maxAttempts: 2,
      interval:    cdk.Duration.seconds(10),
      backoffRate: 2,
    });

    const mailTask = new tasks.LambdaInvoke(this, 'SendDigest', {
      lambdaFunction: mailerFn,
      payload: sfn.TaskInput.fromObject({
        'recipientEmail.$': '$$.Execution.Input.recipientEmail',
        'digest.$':         '$.summary.categories',
      }),
      outputPath: '$.Payload',
    });
    mailTask.addRetry({
      errors:      ['Lambda.ServiceException', 'Lambda.AWSLambdaException'],
      maxAttempts: 2,
      interval:    cdk.Duration.seconds(5),
      backoffRate: 2,
    });

    this.stateMachine = new sfn.StateMachine(this, 'StateMachine', {
      stateMachineName: 'bedrock-smart-digest',
      definitionBody:   sfn.DefinitionBody.fromChainable(
        mapState.next(summarizeTask).next(mailTask),
      ),
      timeout: cdk.Duration.minutes(10),
    });
    (this.stateMachine.node.defaultChild as sfn.CfnStateMachine).overrideLogicalId('DigestStateMachine');
  }
}
