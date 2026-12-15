export interface ConfigRuntime {
  readonly regiao: string;
  readonly userPoolId: string;
  readonly userPoolClientId: string;
  readonly buyerApiUrl: string;
  readonly sellerUrl: string;
}

function limparBarraFinal(url: string): string {
  let limpa = url;
  while (limpa.endsWith('/')) {
    limpa = limpa.slice(0, -1);
  }
  return limpa;
}

/**
 * Carrega a configuração de ambiente em tempo de execução (`/config.json`),
 * evitando embutir IDs de ambiente no bundle estático.
 */
export async function carregarConfigRuntime(
  fetchImpl: typeof fetch = fetch,
): Promise<ConfigRuntime> {
  const resp = await fetchImpl('/config.json', { cache: 'no-store' });
  if (!resp.ok) {
    throw new Error(`Falha ao carregar /config.json (HTTP ${String(resp.status)})`);
  }

  const dados = (await resp.json()) as Partial<ConfigRuntime>;
  if (!dados.userPoolId || !dados.userPoolClientId || !dados.buyerApiUrl || !dados.sellerUrl) {
    throw new Error('Arquivo /config.json incompleto');
  }

  return {
    regiao: dados.regiao ?? 'us-east-1',
    userPoolId: dados.userPoolId,
    userPoolClientId: dados.userPoolClientId,
    buyerApiUrl: limparBarraFinal(dados.buyerApiUrl),
    sellerUrl: limparBarraFinal(dados.sellerUrl),
  };
}
