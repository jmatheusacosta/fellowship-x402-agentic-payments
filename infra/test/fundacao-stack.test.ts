import { App } from 'aws-cdk-lib';
import { describe, expect, it } from 'vitest';
import { FundacaoStack } from '../lib/fundacao-stack.js';

describe('FundacaoStack', () => {
  it('cria a stack inicial com a tag de projeto', () => {
    const app = new App();
    const stack = new FundacaoStack(app, 'TestFundacao');

    const assembly = app.synth();
    expect(assembly.getStackByName(stack.stackName).tags).toEqual({
      Projeto: 'x402-agentic-payments',
    });
  });
});
