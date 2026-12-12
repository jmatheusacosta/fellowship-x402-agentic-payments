import type { PaymentRequirements } from '@x402/core/types';
import type { FornecedorConfiavel } from '../fornecedores.js';
import type { MotivoBloqueio } from './eventos.js';

export type ResultadoValidacao =
  { ok: true; valorAtomico: bigint } | { ok: false; motivo: MotivoBloqueio; detalhe: string };

/** Valida rede, esquema, ativo, destinatário e valor exato contra o fornecedor confiável. */
export function validarRequisitos(
  req: Pick<PaymentRequirements, 'scheme' | 'network' | 'asset' | 'payTo' | 'amount'>,
  fornecedor: FornecedorConfiavel | undefined,
): ResultadoValidacao {
  if (!fornecedor) {
    return {
      ok: false,
      motivo: 'FORNECEDOR_DESCONHECIDO',
      detalhe: 'URL ou método não pertence à lista local de fornecedores confiáveis',
    };
  }

  if (req.scheme !== 'exact' || req.network !== fornecedor.rede) {
    return {
      ok: false,
      motivo: 'REDE_INVALIDA',
      detalhe: `Esperado scheme=exact e network=${fornecedor.rede}, recebido ${req.scheme}/${req.network}`,
    };
  }

  if (req.asset.toLowerCase() !== fornecedor.ativo.toLowerCase()) {
    return {
      ok: false,
      motivo: 'ATIVO_INVALIDO',
      detalhe: `Ativo divergente: esperado ${fornecedor.ativo}, recebido ${req.asset}`,
    };
  }

  if (req.payTo.toLowerCase() !== fornecedor.payToEsperado.toLowerCase()) {
    return {
      ok: false,
      motivo: 'DESTINATARIO_INVALIDO',
      detalhe: `Destinatário divergente: esperado ${fornecedor.payToEsperado}, recebido ${req.payTo}`,
    };
  }

  if (!/^\d+$/.test(req.amount)) {
    return {
      ok: false,
      motivo: 'VALOR_DIVERGENTE',
      detalhe: `Valor atômico inválido: "${req.amount}"`,
    };
  }

  const valorAtomico = BigInt(req.amount);
  if (valorAtomico !== fornecedor.precoAtomicoEsperado) {
    return {
      ok: false,
      motivo: 'VALOR_DIVERGENTE',
      detalhe: `Valor divergente: esperado ${fornecedor.precoAtomicoEsperado.toString()}, recebido ${req.amount}`,
    };
  }

  return { ok: true, valorAtomico };
}
