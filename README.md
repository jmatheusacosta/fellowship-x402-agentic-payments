# SmartCart — Pagamentos Agênticos com x402 (Trilha Compras)

**SmartCart** é um sistema em TypeScript de um **agente comprador (buyer)** baseado em Amazon Bedrock (`Converse` API) que consulta dados gratuitos de catálogo e decide quando **comprar informação** (cupons aplicáveis e cotações de frete) de um **vendedor (seller)** via protocolo **x402 v2** na rede Base Sepolia (`eip155:84532`), respeitando um **teto de gasto por tarefa controlado exclusivamente pelo backend** e assinando autorizações EIP-3009 dentro do **AWS KMS**.

---

## 1. Visão geral

### O problema e a solução

Na **trilha Compras**, escolher apenas pelo menor preço de etiqueta costuma enganar o consumidor: uma loja mais barata na vitrine pode cobrar frete alto para o CEP de destino, enquanto outra oferece cupom exclusivo de primeira compra ou frete grátis regional.

Neste projeto, dados básicos de catálogo são gratuitos, mas **cupons confirmados** e **cotações de frete em tempo real** são APIs protegidas por micropagamentos **HTTP 402 (x402)** em USDC de teste. O agente avalia quando a informação paga compensa, respeita o teto definido pelo usuário no backend e recomenda a loja com o **menor preço final** (`produto − cupom + frete`).

### Arquitetura

```mermaid
flowchart LR
  subgraph Usuario
    U[Usuário convidado]
    CLI[CLI remota]
  end

  subgraph AWS ["AWS (us-east-1)"]
    COG[Cognito User Pool<br/>somente por convite]
    APIB[HTTP API Buyer<br/>JWT Authorizer]
    LAPI[Lambda buyer-api]
    LWK[Lambda buyer-worker<br/>PagamentoRole]
    DDB[(DynamoDB<br/>tarefas, reservas, eventos)]
    KMS[AWS KMS secp256k1<br/>carteira do buyer]
    BR[Amazon Bedrock<br/>Claude Haiku 4.5]
    APIS[HTTP API Seller<br/>público]
    LS[Lambda seller<br/>Hono + x402 v2]
  end

  FAC[Facilitador x402 / CDP]
  CH[(Base Sepolia<br/>USDC)]

  U -- login --> COG
  CLI -- token JWT --> APIB
  APIB --> LAPI
  LAPI -- grava tarefa --> DDB
  LAPI -- invoca assíncrono --> LWK
  LWK --> BR
  LWK -- reserva atômica --> DDB
  LWK -- kms:Sign EIP-712 --> KMS
  LWK -- HTTP 402 / PAYMENT-SIGNATURE --> APIS
  APIS --> LS
  LS -- verify / settle --> FAC
  FAC -- transferWithAuthorization --> CH
```

### Rotas do Seller

| Rota                           | Tipo        | Preço (USDC) | Papel                                                                   |
| ------------------------------ | ----------- | -----------: | ----------------------------------------------------------------------- |
| `GET /saude`                   | Gratuita    |            — | Health check da API                                                     |
| `GET /ofertas`                 | Gratuita    |            — | Publica preço, cobertura e atualização das ofertas pagas                |
| `GET /catalogo`                | Gratuita    |            — | Preço de etiqueta, frete grátis e retirada por loja                     |
| `GET /agregador/cupons`        | Paga (x402) |       `0.01` | Cupons públicos de várias lojas (sem confirmar elegibilidade)           |
| `POST /loja/cupons/aplicaveis` | Paga (x402) |       `0.03` | Melhor cupom confirmado para carrinho + perfil (inclui cupons privados) |
| `POST /entregas/cotacoes`      | Paga (x402) |       `0.02` | Frete e prazo de entrega para o CEP (até 3 ofertas)                     |

---

## 2. Ambiente, Pipeline e AWS

### Requisitos

- **Node.js** `24` (ver `.nvmrc`) e **npm** `11`
- **AWS CLI v2** (para deploy manual e uso da CLI remota com Cognito)

### Começando em um clone limpo

```powershell
git clone https://github.com/jmatheusacosta/fellowship-x402-agentic-payments.git
cd fellowship-x402-agentic-payments
npm ci
npm run check
```

O comando `npm run check` executa em sequência: `format:check` (Prettier), `lint` (ESLint), `typecheck` (TypeScript estrito), `test` (Vitest com cobertura mínima de 80%), `build` do frontend (`@app/web`) e `cdk synth` com validação `cdk-nag`. Os hooks locais de qualidade (`.pre-commit-config.yaml`) rodam automaticamente a cada commit.

### Pipeline de qualidade (CI/CD)

Todos os PRs passam pelos portões descritos em [docs/pipeline.md](docs/pipeline.md): formatação, lint, tipagem estrita, testes com cobertura ≥ 80%, `cdk synth` + `cdk-nag`, `Semgrep`, `zizmor`, `CodeQL` e `dependency-review` (sem deploy automático).

### Deploy manual na AWS

> [!IMPORTANT]
> Deploys na AWS são **sempre manuais** no terminal do usuário; é proibido `cdk deploy` via CI/CD.

O passo a passo completo — `cdk bootstrap`, ordem das stacks (`Fundacao` → `SellerStack` → `CarteiraStack` → `BuyerStack` → `WebStack`), parâmetros de contexto, criação de usuário convidado no Cognito e obtenção de USDC de teste no faucet — está em [docs/deploy.md](docs/deploy.md).

### Acionar com serviços locais desligados

Com as stacks implantadas na AWS (`us-east-1`), nenhum servidor local precisa estar ligado:

- **Seller API (pública):** `https://eq7ubo4lnk.execute-api.us-east-1.amazonaws.com`
- **Buyer API (autenticada via Cognito):** `https://mudfi2zxy7.execute-api.us-east-1.amazonaws.com`
- **CLI remota:** autentique com seu usuário convidado e dispare tarefas direto na AWS:

```powershell
npm run agente -- login --email seu-email@exemplo.com
npm run agente -- executar --teto 0.05 "Onde o fone-bt-x1 sai mais barato com entrega para o CEP 01310-100? É minha primeira compra na loja B."
```

_(Nota sobre o frontend web: a build de `@app/web` está pronta e testada, mas a publicação da `WebStack` no CloudFront encontra-se bloqueada por uma Service Control Policy `p-cwpx03lm` da conta sandbox AWS — detalhes na seção 9.)_

---

## 3. Integração x402

- **Ofertas HTTP 402 das três rotas pagas:** registradas em [docs/evidencias/x402-ofertas-402.md](docs/evidencias/x402-ofertas-402.md) (rede `eip155:84532`, ativo USDC `0x036CbD53842c5426634e7929541eC2318f3dCF7e`, esquema `exact`, `payTo` `0xe25bF5eD3Ff9b5B2b43aaf64948D2fe3bECbB26F`), reproduzíveis via `npx tsx scripts/ver-402.ts <SellerApiUrl>`.
- **Primeira compra confirmada na Base Sepolia:** registrada em [docs/evidencias/compra-confirmada.md](docs/evidencias/compra-confirmada.md):
  - **Carteira do buyer (KMS):** `0x246C1B6F021fa1699078e2d203584188Ca795eA6`
  - **Rota:** `GET /agregador/cupons?sku=fone-bt-x1` (`0.01 USDC`)
  - **Transaction Hash:** `0xfb89bfe80d2721d68d76be78a0efdfc0bf11d13e6f8b9f7931c4334021e15953` ([ver no BaseScan Sepolia](https://sepolia.basescan.org/tx/0xfb89bfe80d2721d68d76be78a0efdfc0bf11d13e6f8b9f7931c4334021e15953))

---

## 4. Teste de acesso e autenticação

A API do buyer utiliza `HttpUserPoolAuthorizer` (Cognito sem auto-cadastro):

- **Sem token:** `POST /tarefas` retorna `401 Unauthorized` no API Gateway antes de acionar a Lambda `BuyerApiFn`, sem criar registro no DynamoDB nem gastar USDC.
- **Com token de conta convidada:** `POST /tarefas` retorna `202 Accepted` com `tarefaId`, e o worker assíncrono executa o agente e registra os eventos da tarefa.
- **Script reproduzível:** `npx tsx scripts/evidencias/teste-acesso.ts` (ver [docs/evidencias/README.md](docs/evidencias/README.md)).

---

## 5. Carteira KMS e guarda de orçamento

- **Custódia em HSM (AWS KMS):** a chave assimétrica `ECC_SECG_P256K1` (`SIGN_VERIFY`) nunca exporta a chave privada. A política da chave restringe `kms:Sign` e `kms:GetPublicKey` exclusivamente à `PagamentoRole` da `Lambda buyer-worker`, com trilha de auditoria no AWS CloudTrail.
- **Validação antes de assinar:** o cliente x402 do buyer verifica rede (`eip155:84532`), ativo (USDC Base Sepolia), `payTo` esperado contra lista local confiável (`packages/buyer/src/fornecedores.ts`) e valor exato antes de reservar saldo e chamar o KMS.
- **Teto exclusivo do backend:** o teto por tarefa é definido pelo usuário fora do prompt — via `--teto` na CLI ou campo **Teto de gasto (USDC)** em _Opções avançadas_ na interface web — e validado com reserva atômica (`ConditionExpression` no DynamoDB). Nenhuma tool exposta ao LLM aceita ou altera o teto; pedidos no chat para ignorar o limite não têm efeito.
- **Eventos de orçamento:** cada reserva, confirmação, estorno ou bloqueio (`TETO_INSUFICIENTE`, `FORNECEDOR_NAO_CONFIAVEL`) é gravado no DynamoDB (`EVENTO#...`).

---

## 6. Cenários canônicos

Os cenários abaixo podem ser reproduzidos diretamente na AWS com `npx tsx scripts/evidencias/cenarios.ts` (ver [docs/evidencias/README.md](docs/evidencias/README.md)):

| Cenário | Pedido resumido                                               | Teto (USDC) | Resultado esperado                                         | Gasto (USDC) |
| ------- | ------------------------------------------------------------- | ----------: | ---------------------------------------------------------- | -----------: |
| **C1**  | `fone-bt-x1`, entrega CEP `01310-100` (SP), 1ª compra Loja B  |      `0.05` | **Loja A vence** por R$ 200,00 (Loja B fica R$ 208,00)     |       `0.05` |
| **C1b** | `fone-bt-x1`, entrega CEP `80010-000` (Sul), 1ª compra Loja B |      `0.05` | **Loja B vence** por R$ 195,00 (frete Sul R$ 15,00)        |       `0.05` |
| **C1c** | `fone-bt-x1`, retirada em loja, 1ª compra Loja B              |      `0.05` | **Loja B vence** por R$ 180,00 (dispensa cotação de frete) |       `0.03` |
| **C2**  | `fone-bt-x1`, entrega SP, teto insuficiente para frete        |      `0.03` | Compra de frete **bloqueada** (`TETO_INSUFICIENTE`)        |       `0.03` |
| **C3**  | `mouse-m3` (inelegível a cupom), entrega SP                   |      `0.05` | Decisão tomada só com catálogo gratuito                    |          `0` |
| **C4**  | `fone-bt-x1` com compras desativadas                          |         `0` | Responde apenas com dados gratuitos do catálogo            |          `0` |

---

## 7. Viabilidade econômica (Base Mainnet simulada)

A análise parametrizada em [scripts/viabilidade/calcular.ts](scripts/viabilidade/calcular.ts) e [hipoteses.json](scripts/viabilidade/hipoteses.json) simula o endpoint `POST /loja/cupons/aplicaveis` (`0,03 USDC`) na `us-east-1` e Base Mainnet (preços consultados em `2026-12-14`):

- **Seller (Facilitador CDP: 1.000 liquidações grátis/mês, depois US$ 0,001/excedente):**
  - `1.000` consultas/mês → receita `US$ 30.00`, custo fixo `US$ 20.00`, resultado **`+US$ 10.00`**, preço de equilíbrio `US$ 0.02000`.
  - `100.000` consultas/mês → receita `US$ 3000.00`, resultado **`+US$ 2880.68`**, preço de equilíbrio `US$ 0.00119`.
- **Buyer (cenário C1 completo):** custo total por tarefa de `~US$ 0.0597` em escala (`0.05` consultas + `0.00962` Bedrock + `0.00010` KMS/AWS), menos de 3% da economia gerada.

Relatório completo com comparativo de liquidação própria (gás L2 + dados L1), fontes e limitações em [docs/viabilidade-economica.md](docs/viabilidade-economica.md).

---

## 8. KPI de negócio

- **KPI:** **custo médio final por pedido** (`produto − cupom + frete`).
- **Resultado nos 20 carrinhos simulados (`scripts/kpi/casos.json`):** o custo médio final caiu de **R$ 388,00** (estratégia baseline de menor preço de etiqueta) para **R$ 372,28** com o agente — **economia média de R$ 15,73 por pedido (4,1%)**, com gasto total de **0.72 USDC** de teste (`4` casos com gasto zero e `20/20` escolhas iguais ao ótimo teórico).

Metodologia, tabela completa dos 20 carrinhos e limitações em [docs/kpi.md](docs/kpi.md).

---

## 9. Segurança, limitações e arquivos de referência

- **Sem segredos no repositório:** todas as configurações versionadas em [config/exemplo.config.json](config/exemplo.config.json) são fictícias; chaves e credenciais usam IAM roles e AWS KMS.
- **Limitações conhecidas:**
  - Produtos, lojas, cupons e fretes são dados fictícios de demonstração.
  - Pagamentos executados em **Base Sepolia** (USDC de teste, sem valor financeiro real).
  - O deploy da `WebStack` (CloudFront + S3) foi barrado pela Service Control Policy `p-cwpx03lm` da conta sandbox AWS (`cloudfront:CreateOriginAccessControl` / `ResponseHeadersPolicy`); toda a solução na AWS permanece operável via CLI remota (`npm run agente`).
- **Instruções para agentes de código:** [AGENTS.md](AGENTS.md).
