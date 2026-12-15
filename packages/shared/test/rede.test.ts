import { describe, expect, it } from 'vitest';
import { CHAIN_ID, REDE_BASE_SEPOLIA, USDC_BASE_SEPOLIA, urlExplorer } from '../src/rede.js';

describe('rede', () => {
  it('define as constantes da rede Base Sepolia e USDC', () => {
    expect(REDE_BASE_SEPOLIA).toBe('eip155:84532');
    expect(CHAIN_ID).toBe(84532);
    expect(USDC_BASE_SEPOLIA).toBe('0x036CbD53842c5426634e7929541eC2318f3dCF7e');
  });

  it('gera a URL do explorer para uma transação', () => {
    expect(urlExplorer('0xabc123')).toBe('https://sepolia.basescan.org/tx/0xabc123');
  });
});
