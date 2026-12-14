# Viabilidade Econômica — Base Mainnet Simulada

> Simulação gerada automaticamente por `scripts/viabilidade/calcular.ts` a partir de `scripts/viabilidade/hipoteses.json`.
> **Região AWS:** `us-east-1` · **Data de referência dos preços:** `2026-12-14` · **Paridade:** `1 USDC = US$ 1.00`

## 1. Resumo executivo e validação da fórmula

- **Endpoint simulado (seller):** `POST /loja/cupons/aplicaveis` ao preço de **0.03 USDC** por consulta.
- **Validação com o exemplo do desafio** (preço `0,01 USDC`, fixo `US$ 5,00`, variável base `US$ 0,002` + facilitador CDP após 1.000 liquidações):
  - `100` vendas/mês → resultado **-US$ 4.20**
  - `10.000` vendas/mês → resultado **+US$ 66.00**

## 2. Lado do Seller (`POST /loja/cupons/aplicaveis` · 0,03 USDC)

### 2.1 Com Facilitador CDP (1.000 liquidações grátis/mês, depois US$ 0,001/excedente)

| Volume mensal |     Receita | Custo fixo | Custo variável (AWS + CDP) |        Resultado | Custo / consulta | Preço de equilíbrio |
| ------------: | ----------: | ---------: | -------------------------: | ---------------: | ---------------: | ------------------: |
|         1.000 |   US$ 30.00 |  US$ 20.00 |                   US$ 0.00 |   **+US$ 10.00** |      US$ 0.02000 |         US$ 0.02000 |
|       100.000 | US$ 3000.00 |  US$ 20.00 |                  US$ 99.32 | **+US$ 2880.68** |      US$ 0.00119 |         US$ 0.00119 |

### 2.2 Comparativo: Liquidação própria na Base Mainnet (gás L2 + dados L1 + relayer)

| Volume mensal |     Receita | Custo fixo (dados + relayer) | Custo variável (AWS + L2/L1) |        Resultado | Custo / consulta | Preço de equilíbrio |
| ------------: | ----------: | ---------------------------: | ---------------------------: | ---------------: | ---------------: | ------------------: |
|         1.000 |   US$ 30.00 |                    US$ 25.00 |                     US$ 1.00 |    **+US$ 4.00** |      US$ 0.02600 |         US$ 0.02600 |
|       100.000 | US$ 3000.00 |                    US$ 25.00 |                   US$ 100.32 | **+US$ 2874.68** |      US$ 0.00125 |         US$ 0.00125 |

- **Custo AWS unitário estimado do seller:** US$ 0.000003 por consulta (Lambda ARM64 512 MB · 150 ms, API Gateway HTTP API, CloudWatch Logs 2 KB/consulta).
- **Interpretação:** a `1.000` consultas/mês, o custo fixo mensal do feed de dados (US$ 20.00) dilui pouco e o preço de equilíbrio fica próximo de US$ 0.0200. A `100.000` consultas/mês, o custo fixo por consulta cai 100×, o custo marginal fica dominado pelos US$ 0,001 de liquidação e o endpoint opera com margem líquida expressiva a 0,03 USDC.

## 3. Lado do Buyer (custo por tarefa vs. economia gerada)

Cenário base de tarefa útil (medição C1 da F07/F10): **0.05 USDC** em compras x402 (`0,03` cupom + `0,02` frete), **2** assinaturas KMS e modelo `us.anthropic.claude-haiku-4-5-20251001-v1:0` (`4500` tokens de entrada / `850` de saída).

| Volume mensal (tarefas) | Consultas x402 | Inferência Bedrock | KMS (`Sign` + chave diluída) | AWS (Lambda/DDB/API) | Custo total / tarefa | Custo total mensal |
| ----------------------: | -------------: | -----------------: | ---------------------------: | -------------------: | -------------------: | -----------------: |
|                   1.000 |     US$ 0.0500 |        US$ 0.00962 |                  US$ 0.00103 |          US$ 0.00006 |       **US$ 0.0607** |          US$ 60.71 |
|                 100.000 |     US$ 0.0500 |        US$ 0.00962 |                  US$ 0.00004 |          US$ 0.00006 |       **US$ 0.0597** |        US$ 5972.18 |

- **Vale a pena comprar a informação?** Com referência preliminar de economia média de **R$ 12.00** por compra útil (~US$ 2.07 a R$ 5.80/US$, valor exato consolidado na F12), o custo total de execução do buyer (~US$ 0.0597 por tarefa em escala) representa menos de 3% da economia obtida — o agente se paga com folga quando a compra evita frete alto ou descobre cupom exclusivo.

## 4. Hipóteses, fontes e limitações

| Componente                                              | Parâmetro adotado                                                    | Fonte                                                                                                                             | Data da consulta |
| ------------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Facilitador CDP                                         | 1000 grátis/mês; US$ 0.001/excedente                                 | https://docs.cdp.coinbase.com/x402/seller/facilitator                                                                             | 2026-12-14       |
| Liquidação própria Base                                 | Gás L2 US$ 0.0005 + L1 US$ 0.0005/tx; relayer US$ 5.00/mês           | https://docs.base.org/specifications/transactions/network-fees                                                                    | 2026-12-14       |
| AWS Seller (`us-east-1`)                                | Lambda ARM64 (512 MB, 150 ms), HTTP API, CW Logs 2 KB/req            | https://aws.amazon.com/lambda/pricing/ ; https://aws.amazon.com/api-gateway/pricing/ ; https://aws.amazon.com/cloudwatch/pricing/ | 2026-12-14       |
| Dados do Seller                                         | Assinatura mensal de feed de cupons: US$ 20.00/mês                   | Hipótese explícita de negócio (assinatura fictícia de feed de cupons em tempo real)                                               | 2026-12-14       |
| Bedrock (`us.anthropic.claude-haiku-4-5-20251001-v1:0`) | Input US$ 1.10/1M; Output US$ 5.50/1M                                | https://aws.amazon.com/bedrock/pricing/                                                                                           | 2026-12-14       |
| AWS KMS (`us-east-1`)                                   | Chave assimétrica US$ 1.00/mês; `Sign` US$ 0.15/10 mil               | https://aws.amazon.com/kms/pricing/                                                                                               | 2026-12-14       |
| AWS Buyer (`us-east-1`)                                 | Worker 6 s, API 4 req/tarefa, DynamoDB On-Demand, Cognito (100 MAUs) | https://aws.amazon.com/lambda/pricing/ ; https://aws.amazon.com/dynamodb/pricing/ ; https://aws.amazon.com/cognito/pricing/       | 2026-12-14       |

### Limitações explícitas

- **Paridade:** adotada paridade fixa `1 USDC = US$ 1,00`; variação cambial BRL/USD não entra nos cálculos principais (apenas na comparação ilustrativa do buyer).
- **Free Tier AWS:** por conservadorismo, não descontamos o _Always Free Tier_ da AWS (Lambda/DynamoDB), considerando apenas a franquia explícita do facilitador CDP (1.000/mês) e os 10.000 MAUs gratuitos do Cognito.
- **Dados fictícios:** o custo do feed de cupons (US$ 20/mês) e o custo de operação de um relayer próprio (US$ 5/mês) são hipóteses explícitas de modelagem.
