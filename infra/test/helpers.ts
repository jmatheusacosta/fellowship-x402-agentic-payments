import { App, Validations } from 'aws-cdk-lib';
import { AwsSolutionsChecks } from 'cdk-nag';
import { FundacaoStack } from '../lib/fundacao-stack.js';

/** @param envAgnostic sintetiza sem conta/região, como o `cdk synth` faz na CI. */
export function buildStack({ envAgnostic = false } = {}): { app: App; stack: FundacaoStack } {
  const app = new App();
  const stack = new FundacaoStack(app, 'TestStack', {
    ...(!envAgnostic && { env: { account: '123456789012', region: 'us-east-1' } }),
  });
  return { app, stack };
}

/** Mesmo conjunto de regras que `bin/app.ts` registra, para falhar nos testes exatamente como no synth. */
export function withNag(app: App): App {
  Validations.of(app).addPlugins(new AwsSolutionsChecks(app));
  return app;
}
