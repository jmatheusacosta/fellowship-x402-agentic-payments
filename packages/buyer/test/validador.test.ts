import { REDE_BASE_SEPOLIA, USDC_BASE_SEPOLIA } from '@app/shared';
import { describe, expect, it } from 'vitest';
import { criarFornecedoresConfiaveis, identificarFornecedor } from '../src/fornecedores.js';
import { validarRequisitos } from '../src/orcamento/validador.js';

const PAY_TO: `0x${string}` = '0x0000000000000000000000000000000000000042';
const fornecedores = criarFornecedoresConfiaveis('https://seller.exemplo.com/', PAY_TO);
const entregas = fornecedores.find((f) => f.id === 'entregas-cotacoes');

describe('orcamento/validador', () => {
  it('identifica fornecedor confiável ignorando query string', () => {
    const achado = identificarFornecedor(
      fornecedores,
      'https://seller.exemplo.com/agregador/cupons?sku=fone-bt-x1',
      'GET',
    );
    expect(achado?.id).toBe('agregador-cupons');
    expect(
      identificarFornecedor(fornecedores, 'https://outro.com/agregador/cupons'),
    ).toBeUndefined();
    expect(identificarFornecedor(fornecedores, 'url-invalida')).toBeUndefined();
  });

  it('aprova requisitos idênticos ao fornecedor confiável', () => {
    const res = validarRequisitos(
      {
        scheme: 'exact',
        network: REDE_BASE_SEPOLIA,
        asset: USDC_BASE_SEPOLIA,
        payTo: PAY_TO,
        amount: '20000',
      },
      entregas,
    );
    expect(res).toEqual({ ok: true, valorAtomico: 20000n });
  });

  it.each([
    ['FORNECEDOR_DESCONHECIDO', undefined, {}],
    ['REDE_INVALIDA', entregas, { network: 'eip155:1' as const }],
    ['REDE_INVALIDA', entregas, { scheme: 'upto' }],
    ['ATIVO_INVALIDO', entregas, { asset: '0x0000000000000000000000000000000000000099' }],
    ['DESTINATARIO_INVALIDO', entregas, { payTo: '0x0000000000000000000000000000000000000099' }],
    ['VALOR_DIVERGENTE', entregas, { amount: '50000' }],
    ['VALOR_DIVERGENTE', entregas, { amount: 'abc' }],
  ] as const)('bloqueia com %s quando requisitos divergem', (motivoEsperado, forn, override) => {
    const res = validarRequisitos(
      {
        scheme: 'exact',
        network: REDE_BASE_SEPOLIA,
        asset: USDC_BASE_SEPOLIA,
        payTo: PAY_TO,
        amount: '20000',
        ...override,
      },
      forn,
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.motivo).toBe(motivoEsperado);
    }
  });
});
