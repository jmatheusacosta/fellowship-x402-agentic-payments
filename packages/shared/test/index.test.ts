import { describe, expect, it } from 'vitest';
import { VERSAO } from '../src/index.js';

describe('shared', () => {
  it('exporta a versão inicial', () => {
    expect(VERSAO).toBe('0.1.0');
  });
});
