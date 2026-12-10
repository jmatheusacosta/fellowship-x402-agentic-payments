import { describe, expect, it } from 'vitest';
import { criarApp } from '../src/app.js';
import { lerConfig } from '../src/config.js';

function criarAppTeste() {
  return criarApp({
    config: lerConfig({ DATA_REFERENCIA: '2026-12-07' }),
    relogio: () => new Date('2026-12-07T03:00:00.000Z'),
  });
}

describe('seller: GET /agregador/cupons', () => {
  it('retorna cupons públicos e aviso de elegibilidade não confirmada', async () => {
    const app = criarAppTeste();
    const res = await app.request('/agregador/cupons?sku=fone-bt-x1');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      cupons: { codigo: string }[];
      atualizadoEm: string;
      aviso: string;
    };
    expect(body.cupons.map((c) => c.codigo)).toEqual(['BEMVINDO10', 'AURORA30', 'COMETA5']);
    expect(body.aviso).toBe('Elegibilidade não confirmada');
    expect(body.atualizadoEm).toBe('2026-12-07T03:00:00.000Z');
  });

  it('retorna vazio para mouse-m3 e rejeita loja inválida com 400', async () => {
    const app = criarAppTeste();

    const mouse = await app.request('/agregador/cupons?sku=mouse-m3');
    expect(mouse.status).toBe(200);
    expect(((await mouse.json()) as { cupons: unknown[] }).cupons).toEqual([]);

    const invalido = await app.request('/agregador/cupons?loja=loja-z');
    expect(invalido.status).toBe(400);
  });
});
