# Deploy manual na AWS

> **Importante:** Conforme as regras do desafio, **nunca** automatize `cdk deploy` via CI/CD. Todos os deploys são executados manualmente no terminal do mantenedor.

## Pré-requisitos

- Credenciais AWS configuradas no terminal (`aws sts get-caller-identity` funcionando na conta/região `us-east-1`).
- Um **endereço público EVM** para recebimento do seller (`SELLER_PAY_TO`, ex.: endereço público de uma conta de teste na Base Sepolia). **Nunca** insira chave privada em arquivos, contexto CDK ou variáveis de ambiente.

## 1. Bootstrap do CDK (apenas uma vez por conta/região)

```powershell
npx --workspace=@app/infra cdk bootstrap
```

## 2. Deploy da `SellerStack` (F04)

Substitua `0xSEU_ENDERECO_PUBLICO` pelo seu endereço público de recebimento:

```powershell
npx --workspace=@app/infra cdk deploy SellerStack -c sellerPayTo=0xSEU_ENDERECO_PUBLICO
```

Ao final, copie o output `SellerApiUrl` exibido no terminal (ex.: `https://abc123.execute-api.us-east-1.amazonaws.com`).

## 3. Validar ofertas HTTP 402 na AWS

Execute o script de inspeção apontando para a `SellerApiUrl` publicada:

```powershell
npx tsx scripts/ver-402.ts https://SEU_ENDPOINT.execute-api.us-east-1.amazonaws.com
```

Confira que as três rotas (`/agregador/cupons`, `/loja/cupons/aplicaveis`, `/entregas/cotacoes`) respondem `402` com `x402Version: 2`, `network: "eip155:84532"`, `payTo` igual ao seu endereço e `amount` `10000`, `30000` e `20000`.
