import { describe, expect, it } from 'vitest';
import { cuponsPublicos, melhorCupom } from '../src/regras/cupons.js';

describe('regras de cupons', () => {
  const dataRef = '2026-12-07';

  describe('agregador de cupons públicos', () => {
    it('omite o cupom privado PRIMEIRA15', () => {
      const publicos = cuponsPublicos({ dataRef });
      expect(publicos.map((c) => c.codigo)).toEqual(['BEMVINDO10', 'AURORA30', 'COMETA5']);
    });

    it('filtra por loja e retorna vazio para produto não elegível', () => {
      expect(cuponsPublicos({ loja: 'loja-b', dataRef }).map((c) => c.codigo)).toEqual([
        'BEMVINDO10',
      ]);
      expect(cuponsPublicos({ sku: 'mouse-m3', dataRef })).toEqual([]);
    });

    it('omite cupons expirados em relação à data de referência', () => {
      expect(cuponsPublicos({ dataRef: '2027-01-01' })).toEqual([]);
    });
  });

  describe('melhorCupom da loja', () => {
    it('aplica BEMVINDO10 na primeira compra na loja-b', () => {
      const res = melhorCupom({
        loja: 'loja-b',
        itens: [{ sku: 'fone-bt-x1', quantidade: 1 }],
        perfil: { primeiraCompraEm: ['loja-b'] },
        dataRef,
        consultadoEm: '2026-12-07T03:00:00Z',
      });
      expect(res).toEqual({
        loja: 'loja-b',
        cupom: { codigo: 'BEMVINDO10', descontoCentavos: 2000 },
        subtotalCentavos: 20000,
        subtotalComDescontoCentavos: 18000,
        consultadoEm: '2026-12-07T03:00:00Z',
      });
    });

    it('não aplica cupom de primeira compra se o cliente já comprou na loja', () => {
      const res = melhorCupom({
        loja: 'loja-b',
        itens: [{ sku: 'fone-bt-x1', quantidade: 1 }],
        perfil: { primeiraCompraEm: [] },
        dataRef,
      });
      expect(res.cupom).toBeNull();
      expect(res.subtotalComDescontoCentavos).toBe(20000);
    });

    it('respeita mínimo de subtotal para AURORA30 (R$ 300)', () => {
      const semMinimo = melhorCupom({
        loja: 'loja-a',
        itens: [{ sku: 'fone-bt-x1', quantidade: 1 }],
        perfil: { primeiraCompraEm: [] },
        dataRef,
      });
      expect(semMinimo.cupom).toBeNull();

      const comMinimo = melhorCupom({
        loja: 'loja-a',
        itens: [{ sku: 'teclado-mec-k2', quantidade: 1 }],
        perfil: { primeiraCompraEm: [] },
        dataRef,
      });
      expect(comMinimo.cupom).toEqual({ codigo: 'AURORA30', descontoCentavos: 3000 });
      expect(comMinimo.subtotalComDescontoCentavos).toBe(32000);
    });

    it('limita PRIMEIRA15 ao teto de desconto de R$ 40 e escolhe o maior desconto na loja-c', () => {
      const res = melhorCupom({
        loja: 'loja-c',
        itens: [{ sku: 'smartwatch-s4', quantidade: 1 }],
        perfil: { primeiraCompraEm: ['loja-c'] },
        dataRef,
      });
      // COMETA5 = 5% de 118000 = 5900 > PRIMEIRA15 (15% capado em 4000) -> COMETA5 vence!
      expect(res.cupom).toEqual({ codigo: 'COMETA5', descontoCentavos: 5900 });

      const foneNaC = melhorCupom({
        loja: 'loja-c',
        itens: [{ sku: 'fone-bt-x1', quantidade: 2 }],
        perfil: { primeiraCompraEm: ['loja-c'] },
        dataRef,
      });
      // Subtotal 43000 (< 50000 de COMETA5); 15% = 6450 -> limitado a 4000
      expect(foneNaC.cupom).toEqual({ codigo: 'PRIMEIRA15', descontoCentavos: 4000 });
    });

    it('bloqueia cupom em itens não elegíveis mesmo misturados no carrinho', () => {
      const apenasMouse = melhorCupom({
        loja: 'loja-b',
        itens: [{ sku: 'mouse-m3', quantidade: 1 }],
        perfil: { primeiraCompraEm: ['loja-b'] },
        dataRef,
      });
      expect(apenasMouse.cupom).toBeNull();

      const misto = melhorCupom({
        loja: 'loja-b',
        itens: [
          { sku: 'fone-bt-x1', quantidade: 1 },
          { sku: 'mouse-m3', quantidade: 1 },
        ],
        perfil: { primeiraCompraEm: ['loja-b'] },
        dataRef,
      });
      // 10% só sobre o fone (20000) = 2000; subtotal total = 29500
      expect(misto.cupom).toEqual({ codigo: 'BEMVINDO10', descontoCentavos: 2000 });
      expect(misto.subtotalCentavos).toBe(29500);
      expect(misto.subtotalComDescontoCentavos).toBe(27500);
    });
  });
});
