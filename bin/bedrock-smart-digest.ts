#!/usr/bin/env node
import 'dotenv/config';
import * as cdk from 'aws-cdk-lib/core';
import { BedrockSmartDigestStack } from '../lib/bedrock-smart-digest-stack';

const app = new cdk.App();
new BedrockSmartDigestStack(app, 'BedrockSmartDigestStack', {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region:  process.env.CDK_DEFAULT_REGION,
  },
});
