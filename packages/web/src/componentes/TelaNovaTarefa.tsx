import { useState, type SyntheticEvent } from 'react';
import type { ClienteApi, ConfigBackend } from '../api.js';
import { CENARIOS_RAPIDOS, type CenarioRapido } from '../dominio/cenarios.js';
import { IconeEscudo, IconeSeta } from './Icones.js';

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

const AJUSTES_TETO = [
  { valor: '0', rotulo: '0 · Sem compras' },
  { valor: '0.03', rotulo: '0.03 · Teto restrito' },
  { valor: '0.05', rotulo: '0.05 · Padrão' },
] as const;

export function TelaNovaTarefa({ api, config, aoCriarTarefa }: PropsTelaNovaTarefa) {
  const [pedido, setPedido] = useState('');
  const [tetoUsdc, setTetoUsdc] = useState(config.tetoPadraoUsdc);
  const [cenarioAtivo, setCenarioAtivo] = useState<string | null>(null);
  const [avancadasAbertas, setAvancadasAbertas] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function aplicarCenario(cenario: CenarioRapido) {
    setPedido(cenario.pedido);
    setCenarioAtivo(cenario.id);
    setErro(null);
    if (cenario.abrirAvancadas) {
      setAvancadasAbertas(true);
    }
    if (cenario.tetoSugeridoUsdc) {
      const max = Number(config.tetoMaximoUsdc);
      const sugerido = Number(cenario.tetoSugeridoUsdc);
      if (!Number.isNaN(max) && sugerido <= max) {
        setTetoUsdc(cenario.tetoSugeridoUsdc);
      }
    }
  }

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
      setCenarioAtivo(null);
      aoCriarTarefa(criada.tarefaId);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao criar tarefa');
    } finally {
      setEnviando(false);
    }
  }

  const maxPermitido = Number(config.tetoMaximoUsdc);

  return (
    <section className="card">
      <div className="cabecalho-tarefa">
        <div>
          <h2>Nova tarefa de compra</h2>
          <p className="subtitulo" style={{ marginBottom: 0 }}>
            Descreva o produto e o CEP/modalidade. O SmartCart decide quando comprar dados via x402.
          </p>
        </div>
      </div>

      <form onSubmit={(e) => void aoEnviar(e)} className="formulario" style={{ marginTop: '1rem' }}>
        <label>
          O que você deseja comparar e comprar?
          <textarea
            rows={4}
            value={pedido}
            onChange={(e) => {
              setPedido(e.target.value);
              setCenarioAtivo(null);
            }}
            placeholder="Ex.: Onde o fone-bt-x1 sai mais barato com entrega para o CEP 01310-100? É minha primeira compra na loja B."
          />
        </label>

        <div>
          <span className="rotulo-secao">Cenários rápidos de demonstração</span>
          <div className="cenarios-grade">
            {CENARIOS_RAPIDOS.map((cen) => (
              <button
                key={cen.id}
                type="button"
                className={`cenario-chip ${cenarioAtivo === cen.id ? 'ativo' : ''}`}
                onClick={() => {
                  aplicarCenario(cen);
                }}
              >
                <span className="cenario-topo">
                  <strong>{cen.titulo}</strong>
                  <span className="badge badge-neutro">{cen.tag}</span>
                </span>
                <span className="cenario-resumo">{cen.resumo}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="avancado">
          <button
            type="button"
            className="btn-nav"
            aria-expanded={avancadasAbertas}
            onClick={() => {
              setAvancadasAbertas((v) => !v);
            }}
          >
            {avancadasAbertas ? '▼ Opções avançadas' : '▶ Opções avançadas'}
          </button>

          {avancadasAbertas && (
            <div className="avancadas-corpo" style={{ marginTop: '0.75rem' }}>
              <label>
                Teto de gasto por tarefa (USDC de teste)
                <input
                  type="text"
                  inputMode="decimal"
                  className="tabular"
                  value={tetoUsdc}
                  onChange={(e) => {
                    setTetoUsdc(e.target.value);
                  }}
                />
              </label>

              <div className="teto-pilulas">
                {AJUSTES_TETO.filter((p) => Number(p.valor) <= maxPermitido).map((p) => (
                  <button
                    key={p.valor}
                    type="button"
                    className={`secundario btn-compacto ${tetoUsdc.trim() === p.valor ? 'ativo' : ''}`}
                    onClick={() => {
                      setTetoUsdc(p.valor);
                    }}
                  >
                    {p.rotulo}
                  </button>
                ))}
              </div>

              <small className="ajuda">
                Padrão: {config.tetoPadraoUsdc} USDC · Máximo: {config.tetoMaximoUsdc} USDC · 0
                desativa compras.
              </small>
              <p className="nota-seguranca">
                <IconeEscudo tamanho={14} />
                <span>
                  O teto é enviado separadamente ao backend e aplicado antes de qualquer assinatura
                  no AWS KMS. Mensagens no chat não podem alterá-lo.
                </span>
              </p>
            </div>
          )}
        </div>

        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}

        <div>
          <button type="submit" disabled={enviando}>
            {enviando ? 'Executando...' : 'Executar'}
            <IconeSeta tamanho={15} />
          </button>
        </div>
      </form>
    </section>
  );
}
