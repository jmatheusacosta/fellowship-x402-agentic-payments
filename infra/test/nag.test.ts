import * as iam from 'aws-cdk-lib/aws-iam';
import { describe, expect, it } from 'vitest';
import { buildStack, withNag } from './helpers.js';

describe('cdk-nag AwsSolutions', () => {
  it.each([
    ['uma conta/região concreta', false],
    ['uma stack agnóstica de ambiente', true],
  ])('sintetiza sem achados não justificados para %s', (_label, envAgnostic) => {
    const { app } = buildStack({ envAgnostic });
    expect(() => withNag(app).synth()).not.toThrow();
  });

  // Prova que o portão está armado: um curinga novo sem justificativa quebra o synth.
  it('bloqueia uma permissão curinga sem justificativa', () => {
    const { app, stack } = buildStack();
    const role = new iam.Role(stack, 'RoleTeste', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
    });
    role.addToPolicy(new iam.PolicyStatement({ actions: ['s3:GetObject'], resources: ['*'] }));
    expect(() => withNag(app).synth()).toThrow(/AwsSolutions-IAM5/);
  });
});
