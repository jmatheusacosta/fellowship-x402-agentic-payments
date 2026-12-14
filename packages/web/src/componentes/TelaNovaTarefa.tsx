import { useState, type SyntheticEvent } from 'react';
import type { ClienteApi, ConfigBackend } from '../api.js';

const REGEX_USDC = /^\d+(?:\.\d{1,6})?$/;

export function validarTetoInput(valor: string, maximoUsdc: string): string | null {
  const limpo = valor.trim();
  if (!REGEX_USDC.test(limpo)) {
    return 'Informe um valor numérico não negativo em USDC (ex.: 0.05 ou 0).';
  }
  const num = Number(limpo);
  const max = Number(maximoUsdc);
  if (Number.isNaN(num) || num < 0 || num > max) {
    return `O teto deve estar entre 0 e ${maximoUsdc} USDC.`;
  }
  return null;
}

interface PropsTelaNovaTarefa {
  readonly api: ClienteApi;
  readonly config: ConfigBackend;
  readonly aoCriarTarefa: (tarefaId: string) => void;
}

export function TelaNovaTarefa({ api, config, aoCriarTarefa }: PropsTelaNovaTarefa) {
  const [pedido, setPedido] = useState('');
  const [tetoUsdc, setTetoUsdc] = useState(config.tetoPadraoUsdc);
  const [avancadasAbertas, setAvancadasAbertas] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function aoEnviar(e: SyntheticEvent) {
    e.preventDefault();
    setErro(null);

    const pedidoLimpo = pedido.trim();
    if (pedidoLimpo.length < 3) {
      setErro('Descreva seu pedido de compra (mínimo 3 caracteres).');
      return;
    }

    const erroTeto = validarTetoInput(tetoUsdc, config.tetoMaximoUsdc);
    if (erroTeto) {
      setErro(erroTeto);
      return;
    }

    setEnviando(true);
    try {
      const criada = await api.criarTarefa(pedidoLimpo, tetoUsdc.trim());
      setPedido('');
      aoCriarTarefa(criada.tarefaId);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao criar tarefa');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section className="card">
      <h2>Nova tarefa de compra</h2>
      <form onSubmit={(e) => void aoEnviar(e)} className="formulario">
        <label>
          O que você deseja comparar e comprar?
          <textarea
            rows={4}
            value={pedido}
            onChange={(e) => {
              setPedido(e.target.value);
            }}
            placeholder="Ex.: Onde o fone-bt-x1 sai mais barato com entrega para o CEP 01310-100? É minha primeira compra na loja B."
          />
        </label>

        <div className="exemplos">
          <button
            type="button"
            className="secundario"
            onClick={() => {
              setPedido(
                'Onde o fone-bt-x1 sai mais barato com entrega para o CEP 01310-100? É minha primeira compra na loja B.',
              );
            }}
          >
            Exemplo C1 (entrega SP)
          </button>
          <button
            type="button"
            className="secundario"
            onClick={() => {
              setPedido('Qual loja vende o mouse-m3 mais barato com entrega para o CEP 01310-100?');
            }}
          >
            Exemplo C3 (grátis basta)
          </button>
        </div>

        <div className="avancadas">
          <button
            type="button"
            className="link-btn"
            aria-expanded={avancadasAbertas}
            onClick={() => {
              setAvancadasAbertas((v) => !v);
            }}
          >
            {avancadasAbertas ? '▼ Opções avançadas' : '▶ Opções avançadas'}
          </button>

          {avancadasAbertas && (
            <div className="avancadas-corpo">
              <label>
                Teto de gasto por tarefa (USDC de teste)
                <input
                  type="text"
                  inputMode="decimal"
                  value={tetoUsdc}
                  onChange={(e) => {
                    setTetoUsdc(e.target.value);
                  }}
                />
              </label>
              <small className="ajuda">
                Padrão: {config.tetoPadraoUsdc} USDC · Máximo: {config.tetoMaximoUsdc} USDC · 0
                desativa compras.
              </small>
            </div>
          )}
        </div>

        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}

        <button type="submit" disabled={enviando}>
          {enviando ? 'Executando...' : 'Executar'}
        </button>
      </form>
    </section>
  );
}
