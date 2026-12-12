import { OFERTAS_PAGAS, type OfertaPagaId, type REDE_BASE_SEPOLIA } from '@app/shared';

export interface FornecedorConfiavel {
  id: OfertaPagaId;
  url: string;
  metodo: 'GET' | 'POST';
  precoAtomicoEsperado: bigint;
  payToEsperado: `0x${string}`;
  rede: typeof REDE_BASE_SEPOLIA;
  ativo: `0x${string}`;
}

/** Constrói a lista local de fornecedores confiáveis a partir das ofertas de `@app/shared`. */
export function criarFornecedoresConfiaveis(
  sellerBaseUrl: string,
  payToEsperado: `0x${string}`,
): FornecedorConfiavel[] {
  let baseLimpa = sellerBaseUrl;
  while (baseLimpa.endsWith('/')) {
    baseLimpa = baseLimpa.slice(0, -1);
  }
  return OFERTAS_PAGAS.map((oferta) => ({
    id: oferta.id,
    url: `${baseLimpa}${oferta.caminho}`,
    metodo: oferta.metodo,
    precoAtomicoEsperado: oferta.precoAtomico,
    payToEsperado,
    rede: oferta.rede,
    ativo: oferta.ativo,
  }));
}

/** Localiza o fornecedor confiável correspondente à URL (ignorando query string) e método opcional. */
export function identificarFornecedor(
  fornecedores: readonly FornecedorConfiavel[],
  urlRequisicao: string,
  metodo?: string,
): FornecedorConfiavel | undefined {
  let alvo: URL;
  try {
    alvo = new URL(urlRequisicao);
  } catch {
    return undefined;
  }

  return fornecedores.find((f) => {
    const esperado = new URL(f.url);
    const mesmaRota = esperado.origin === alvo.origin && esperado.pathname === alvo.pathname;
    if (!mesmaRota) {
      return false;
    }
    return metodo ? f.metodo === metodo.toUpperCase() : true;
  });
}
