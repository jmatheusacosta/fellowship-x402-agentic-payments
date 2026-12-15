import { CepSchema } from '../schemas.js';
import type { LojaId, Regiao } from '../tipos.js';

/** Determina a região de frete a partir do primeiro dígito do CEP. */
export function regiaoDoCep(cep: string): Regiao {
  const normalizado = CepSchema.parse(cep);
  const primeiro = normalizado[0];
  if (primeiro === '0' || primeiro === '1') {
    return 'SP';
  }
  if (primeiro === '2' || primeiro === '3') {
    return 'Sudeste';
  }
  if (primeiro === '8' || primeiro === '9') {
    return 'Sul';
  }
  return 'N/NE/CO';
}

/** Avalia a regra pública de frete grátis do catálogo para uma loja e CEP opcional. */
export function freteGratisCatalogo(loja: LojaId, cep?: string): boolean {
  if (loja === 'loja-a') {
    return true;
  }
  if (loja === 'loja-b') {
    return false;
  }
  if (!cep) {
    return false;
  }
  const regiao = regiaoDoCep(cep);
  return regiao === 'SP' || regiao === 'Sudeste';
}
