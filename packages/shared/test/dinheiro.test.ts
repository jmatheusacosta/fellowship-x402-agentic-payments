import { describe, expect, it } from 'vitest';
import {
  USDC_CASAS_DECIMAIS,
  atomicoParaUsdc,
  formatarBRL,
  usdcParaAtomico,
  validarCentavos,
} from '../src/dinheiro.js';

describe('dinheiro', () => {
  it('expõe 6 casas decimais para USDC', () => {
    expect(USDC_CASAS_DECIMAIS).toBe(6);
  });

  describe('centavos e formatarBRL', () => {
    it('formata centavos inteiros em BRL', () => {
      expect(formatarBRL(0)).toBe('R$ 0,00');
      expect(formatarBRL(20000)).toBe('R$ 200,00');
      expect(formatarBRL(1550)).toBe('R$ 15,50');
    });

    it('rejeita centavos negativos ou não inteiros', () => {
      expect(() => validarCentavos(-1)).toThrow(RangeError);
      expect(() => validarCentavos(10.5)).toThrow(RangeError);
      expect(() => formatarBRL(Number.NaN)).toThrow(RangeError);
    });
  });

  describe('usdcParaAtomico', () => {
    it('converte strings válidas para unidades atômicas em bigint', () => {
      expect(usdcParaAtomico('0')).toBe(0n);
      expect(usdcParaAtomico('0.01')).toBe(10000n);
      expect(usdcParaAtomico('0.05')).toBe(50000n);
      expect(usdcParaAtomico('1')).toBe(1000000n);
      expect(usdcParaAtomico('1.234567')).toBe(1234567n);
    });

    it.each(['', '-0.05', '0.0000001', '.5', '1.', 'abc', '0,05', ' 0.05'])(
      'rejeita entrada inválida "%s"',
      (entrada) => {
        expect(() => usdcParaAtomico(entrada)).toThrow(RangeError);
      },
    );
  });

  describe('atomicoParaUsdc', () => {
    it('converte unidades atômicas para string decimal', () => {
      expect(atomicoParaUsdc(0n)).toBe('0');
      expect(atomicoParaUsdc(10000n)).toBe('0.01');
      expect(atomicoParaUsdc(50000n)).toBe('0.05');
      expect(atomicoParaUsdc(1000000n)).toBe('1');
      expect(atomicoParaUsdc(1n)).toBe('0.000001');
    });

    it('rejeita valores negativos', () => {
      expect(() => atomicoParaUsdc(-1n)).toThrow(RangeError);
    });
  });
});
