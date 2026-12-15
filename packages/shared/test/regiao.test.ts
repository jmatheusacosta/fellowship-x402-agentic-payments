import { describe, expect, it } from 'vitest';
import { freteGratisCatalogo, regiaoDoCep } from '../src/regras/regiao.js';

describe('região do CEP e frete grátis', () => {
  it('classifica a região pelo primeiro dígito do CEP', () => {
    expect(regiaoDoCep('01310-100')).toBe('SP');
    expect(regiaoDoCep('13000000')).toBe('SP');
    expect(regiaoDoCep('20040002')).toBe('Sudeste');
    expect(regiaoDoCep('30130010')).toBe('Sudeste');
    expect(regiaoDoCep('40010000')).toBe('N/NE/CO');
    expect(regiaoDoCep('70040010')).toBe('N/NE/CO');
    expect(regiaoDoCep('80010-000')).toBe('Sul');
    expect(regiaoDoCep('90010000')).toBe('Sul');
  });

  it('avalia frete grátis público por loja e CEP', () => {
    expect(freteGratisCatalogo('loja-a')).toBe(true);
    expect(freteGratisCatalogo('loja-b', '01310100')).toBe(false);
    expect(freteGratisCatalogo('loja-c')).toBe(false);
    expect(freteGratisCatalogo('loja-c', '01310100')).toBe(true);
    expect(freteGratisCatalogo('loja-c', '20040002')).toBe(true);
    expect(freteGratisCatalogo('loja-c', '80010000')).toBe(false);
  });
});
