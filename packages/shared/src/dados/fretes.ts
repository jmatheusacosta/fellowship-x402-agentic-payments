import type { FreteRegiao, LojaId, Regiao } from '../tipos.js';

export const TABELA_FRETES: Record<LojaId, Record<Regiao, FreteRegiao>> = {
  'loja-a': {
    SP: { freteCentavos: 0, prazoDiasUteis: 2 },
    Sudeste: { freteCentavos: 0, prazoDiasUteis: 3 },
    'N/NE/CO': { freteCentavos: 0, prazoDiasUteis: 7 },
    Sul: { freteCentavos: 0, prazoDiasUteis: 5 },
  },
  'loja-b': {
    SP: { freteCentavos: 2800, prazoDiasUteis: 3 },
    Sudeste: { freteCentavos: 3200, prazoDiasUteis: 4 },
    'N/NE/CO': { freteCentavos: 4500, prazoDiasUteis: 8 },
    Sul: { freteCentavos: 1500, prazoDiasUteis: 2 },
  },
  'loja-c': {
    SP: { freteCentavos: 0, prazoDiasUteis: 2 },
    Sudeste: { freteCentavos: 0, prazoDiasUteis: 3 },
    'N/NE/CO': { freteCentavos: 3900, prazoDiasUteis: 9 },
    Sul: { freteCentavos: 2900, prazoDiasUteis: 6 },
  },
};
