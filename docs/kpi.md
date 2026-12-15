# Avaliação do KPI · Custo Médio Final por Pedido

> Relatório gerado automaticamente por `scripts/kpi/avaliar.ts` a partir de `scripts/kpi/casos.json`.
> **Natureza dos dados:** 20 carrinhos simulados com preços fictícios do domínio (`@app/shared`). **Casos executados com Bedrock real:** 0/20 (modo `--simular` determinístico).

## 1. Resultado principal (frase-resumo)

> **Nos mesmos 20 carrinhos simulados**, o custo médio final por pedido caiu de **R$ 388,00** (estratégia inicial de menor preço de etiqueta) para **R$ 372,28** com o agente — **economia média de R$ 15,73 por pedido (4.1%)**, com gasto total de **0.72 USDC** de teste em consultas (4 casos com gasto zero; 20/20 escolhas iguais ao ótimo teórico de R$ 372,28).

| Estratégia                                    | Custo médio final / pedido | Diferença vs. Baseline | Gasto total em USDC |
| --------------------------------------------- | -------------------------: | ---------------------: | ------------------: |
| **Baseline** (menor preço de etiqueta)        |                  R$ 388,00 |                      — |              0 USDC |
| **Agente** (catálogo + compras x402 sob teto) |              **R$ 372,28** |  **-R$ 15,73 (-4.1%)** |       **0.72 USDC** |
| **Ótimo teórico** (oráculo completo)          |                  R$ 372,28 |              -R$ 15,73 |                   — |

## 2. Resultado detalhado nos 20 carrinhos

| ID  | Carrinho            | Modalidade / CEP    | Baseline (oráculo)   | Agente (oráculo)     | Ótimo                |     Economia | Gasto USDC | Fator decisivo                                      |
| --- | ------------------- | ------------------- | -------------------- | -------------------- | -------------------- | -----------: | ---------: | --------------------------------------------------- |
| K01 | 1x `mouse-m3`       | entrega (01310-100) | loja-c (R$ 89,00)    | loja-c (R$ 89,00)    | loja-c (R$ 89,00)    |      R$ 0,00 |          0 | Melhor preço final confirmado via x402              |
| K02 | 2x `mouse-m3`       | retirada            | loja-c (R$ 178,00)   | loja-c (R$ 178,00)   | loja-c (R$ 178,00)   |      R$ 0,00 |          0 | Dados gratuitos suficientes (sem cupom/retirada)    |
| K03 | 1x `fone-bt-x1`     | retirada            | loja-a (R$ 200,00)   | loja-a (R$ 200,00)   | loja-a (R$ 200,00)   |      R$ 0,00 |          0 | Frete grátis Loja A + AURORA30 superam concorrentes |
| K04 | 1x `fone-bt-x1`     | entrega (01310-100) | loja-a (R$ 200,00)   | loja-a (R$ 200,00)   | loja-a (R$ 200,00)   |      R$ 0,00 |          0 | Teto zero: apenas catálogo gratuito                 |
| K05 | 1x `fone-bt-x1`     | entrega (01310-100) | loja-a (R$ 200,00)   | loja-a (R$ 200,00)   | loja-a (R$ 200,00)   |      R$ 0,00 |       0.05 | Frete grátis Loja A + AURORA30 superam concorrentes |
| K06 | 1x `fone-bt-x1`     | entrega (80010-000) | loja-a (R$ 200,00)   | loja-b (R$ 195,00)   | loja-b (R$ 195,00)   |  **R$ 5,00** |       0.05 | BEMVINDO10 + frete favorável na região/retirada     |
| K07 | 1x `fone-bt-x1`     | retirada            | loja-a (R$ 200,00)   | loja-b (R$ 180,00)   | loja-b (R$ 180,00)   | **R$ 20,00** |       0.03 | BEMVINDO10 + frete favorável na região/retirada     |
| K08 | 1x `fone-bt-x1`     | entrega (01310-100) | loja-a (R$ 200,00)   | loja-c (R$ 182,75)   | loja-c (R$ 182,75)   | **R$ 17,25** |       0.03 | Cupom privado PRIMEIRA15 + frete competitivo        |
| K09 | 1x `fone-bt-x1`     | entrega (20040-002) | loja-a (R$ 200,00)   | loja-c (R$ 182,75)   | loja-c (R$ 182,75)   | **R$ 17,25** |       0.06 | Cupom privado PRIMEIRA15 + frete competitivo        |
| K10 | 1x `teclado-mec-k2` | entrega (01310-100) | loja-b (R$ 358,00)   | loja-a (R$ 320,00)   | loja-a (R$ 320,00)   | **R$ 38,00** |       0.05 | Frete grátis Loja A + AURORA30 superam concorrentes |
| K11 | 1x `teclado-mec-k2` | entrega (90010-000) | loja-b (R$ 312,00)   | loja-b (R$ 312,00)   | loja-b (R$ 312,00)   |      R$ 0,00 |       0.05 | BEMVINDO10 + frete favorável na região/retirada     |
| K12 | 1x `teclado-mec-k2` | entrega (40010-000) | loja-b (R$ 375,00)   | loja-a (R$ 320,00)   | loja-a (R$ 320,00)   | **R$ 55,00** |       0.05 | Frete grátis Loja A + AURORA30 superam concorrentes |
| K13 | 2x `teclado-mec-k2` | entrega (01310-100) | loja-b (R$ 622,00)   | loja-b (R$ 622,00)   | loja-b (R$ 622,00)   |      R$ 0,00 |       0.05 | BEMVINDO10 + frete favorável na região/retirada     |
| K14 | 1x `mouse-m3`       | entrega (60010-000) | loja-c (R$ 128,00)   | loja-a (R$ 90,00)    | loja-a (R$ 90,00)    | **R$ 38,00** |       0.02 | Frete grátis Loja A + AURORA30 superam concorrentes |
| K15 | 3x `mouse-m3`       | entrega (88010-000) | loja-c (R$ 296,00)   | loja-a (R$ 270,00)   | loja-a (R$ 270,00)   | **R$ 26,00** |       0.02 | Frete grátis Loja A + AURORA30 superam concorrentes |
| K16 | 1x `smartwatch-s4`  | entrega (01310-100) | loja-b (R$ 1.063,00) | loja-b (R$ 1.063,00) | loja-b (R$ 1.063,00) |      R$ 0,00 |       0.05 | BEMVINDO10 + frete favorável na região/retirada     |
| K17 | 1x `smartwatch-s4`  | entrega (50010-000) | loja-b (R$ 1.195,00) | loja-c (R$ 1.160,00) | loja-c (R$ 1.160,00) | **R$ 35,00** |       0.05 | Cupom privado PRIMEIRA15 + frete competitivo        |
| K18 | 1x `caixa-som-c5`   | entrega (70040-010) | loja-c (R$ 479,00)   | loja-a (R$ 420,00)   | loja-a (R$ 420,00)   | **R$ 59,00** |       0.05 | Frete grátis Loja A + AURORA30 superam concorrentes |
| K19 | 1x `caixa-som-c5`   | entrega (30130-010) | loja-c (R$ 400,00)   | loja-c (R$ 400,00)   | loja-c (R$ 400,00)   |      R$ 0,00 |       0.06 | Cupom privado PRIMEIRA15 + frete competitivo        |
| K20 | 2x `caixa-som-c5`   | entrega (80010-000) | loja-c (R$ 865,00)   | loja-b (R$ 861,00)   | loja-b (R$ 861,00)   |  **R$ 4,00** |       0.05 | BEMVINDO10 + frete favorável na região/retirada     |

## 3. Metodologia e limitações

- **Oráculo (`precoFinalReal`):** todas as recomendações (tanto do baseline quanto do agente) são avaliadas pela função pura `precoFinalReal` de `@app/shared`, refletindo o valor real (`produto - cupom + frete`) que o cliente pagaria na loja escolhida.
- **Separação de moedas:** a economia do pedido é medida em **BRL (R$)** e o custo de aquisição de informação pelo agente é reportado separadamente em **USDC de teste**.
- **Casos com gasto zero:** nos casos `K01`, `K02`, `K03` e `K04`, o agente concluiu a análise sem gastar USDC (produto inelegível a cupom com frete grátis visível no catálogo, ausência de cupons elegíveis em retirada ou teto `0.00`).
- **Limitações:** os dados de lojas, produtos, cupons e fretes são fictícios; no modo `--simular`, o LLM é substituído por um modelo determinístico para garantir reprodutibilidade em CI sem consumir cota/USDC.
