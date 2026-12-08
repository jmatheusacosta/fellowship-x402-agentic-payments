import type { Produto, Sku } from '../tipos.js';

export const PRODUTOS_POR_SKU: Record<Sku, Produto> = {
  'fone-bt-x1': {
    sku: 'fone-bt-x1',
    nome: 'Fone Bluetooth X1',
    elegivelCupom: true,
    precosCentavos: { 'loja-a': 20000, 'loja-b': 20000, 'loja-c': 21500 },
  },
  'teclado-mec-k2': {
    sku: 'teclado-mec-k2',
    nome: 'Teclado Mecânico K2',
    elegivelCupom: true,
    precosCentavos: { 'loja-a': 35000, 'loja-b': 33000, 'loja-c': 36000 },
  },
  'mouse-m3': {
    sku: 'mouse-m3',
    nome: 'Mouse Sem Fio M3',
    elegivelCupom: false,
    precosCentavos: { 'loja-a': 9000, 'loja-b': 9500, 'loja-c': 8900 },
  },
  'smartwatch-s4': {
    sku: 'smartwatch-s4',
    nome: 'Smartwatch S4',
    elegivelCupom: true,
    precosCentavos: { 'loja-a': 120000, 'loja-b': 115000, 'loja-c': 118000 },
  },
  'caixa-som-c5': {
    sku: 'caixa-som-c5',
    nome: 'Caixa de Som C5',
    elegivelCupom: true,
    precosCentavos: { 'loja-a': 45000, 'loja-b': 47000, 'loja-c': 44000 },
  },
};

export const PRODUTOS: readonly Produto[] = Object.values(PRODUTOS_POR_SKU);
