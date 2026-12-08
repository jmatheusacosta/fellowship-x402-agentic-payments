import { describe, expect, it } from 'vitest';
import { criarApp } from '../src/app.js';
import { lerConfig } from '../src/config.js';

function criarAppTeste() {
  return criarApp({
    config: lerConfig({ SELLER_PAY_TO: '0x0000000000000000000000000000000000000099' }),
    relogio: () => new Date('2026-12-07T03:00:00.000Z'),
  });
}

describe('seller: rotas gratuitas e erros', () => {
  it('GET /saude retorna ok e versão', async () => {
    const app = criarAppTeste();
    const res = await app.request('/saude');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok', versao: '0.1.0' });
  });

  it('GET /ofertas lista as 3 ofertas pagas com payTo configurado', async () => {
    const app = criarAppTeste();
    const res = await app.request('/ofertas');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { id: string; payTo: string; preco: { atomico: string } }[];
    expect(body).toHaveLength(3);
    expect(body[0]?.payTo).toBe('0x0000000000000000000000000000000000000099');
    expect(body[1]?.preco.atomico).toBe('30000');
  });

  it('GET /catalogo sem sku lista todos os produtos; com sku e cep retorna produto único', async () => {
    const app = criarAppTeste();

    const todos = await app.request('/catalogo');
    expect(todos.status).toBe(200);
    expect((await todos.json()) as unknown[]).toHaveLength(5);

    const fone = await app.request('/catalogo?sku=fone-bt-x1&cep=01310-100');
    expect(fone.status).toBe(200);
    expect(await fone.json()).toEqual({
      sku: 'fone-bt-x1',
      nome: 'Fone Bluetooth X1',
      elegivelCupom: true,
      ofertas: [
        { loja: 'loja-a', precoCentavos: 20000, freteGratis: true, retiradaDisponivel: true },
        { loja: 'loja-b', precoCentavos: 20000, freteGratis: false, retiradaDisponivel: true },
        { loja: 'loja-c', precoCentavos: 21500, freteGratis: true, retiradaDisponivel: true },
      ],
      atualizadoEm: '2026-12-07T03:00:00.000Z',
    });
  });

  it('GET /catalogo com CEP inválido retorna 400 estruturado', async () => {
    const app = criarAppTeste();
    const res = await app.request('/catalogo?cep=123');
    expect(res.status).toBe(400);
    const body = (await res.json()) as { erro: string; detalhes: string[] };
    expect(body.erro).toBe('Dados de entrada inválidos');
    expect(body.detalhes.length).toBeGreaterThan(0);
  });

  it('expõe cabeçalhos PAYMENT-REQUIRED e PAYMENT-RESPONSE no CORS e retorna 404 para rota desconhecida', async () => {
    const app = criarAppTeste();
    const res = await app.request('/inexistente');
    expect(res.status).toBe(404);
    expect(res.headers.get('access-control-expose-headers')).toContain('PAYMENT-REQUIRED');
    expect(res.headers.get('access-control-expose-headers')).toContain('PAYMENT-RESPONSE');
  });
});
