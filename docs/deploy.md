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

## 4. Deploy da `CarteiraStack` e custódia KMS (F05)

A `CarteiraStack` cria uma chave assimétrica **AWS KMS `ECC_SECG_P256K1` / `SIGN_VERIFY`** (`alias/buyer-carteira`, `RemovalPolicy.RETAIN`) e a role `PagamentoRole`.

- A conta raiz (admin) **não** possui permissão `kms:Sign`. Apenas a `PagamentoRole` pode assinar.
- **Auditoria:** toda chamada `kms:Sign` é registrada automaticamente pelo **AWS CloudTrail** (eventos de gerenciamento).

Para testar scripts locais de compra, passe o ARN do seu usuário/role IAM local em `principalDev`:

```powershell
$arnDev = (aws sts get-caller-identity --query Arn --output text --profile joao_fellowship)
npx --workspace=@app/infra cdk deploy CarteiraStack -c principalDev=$arnDev --profile joao_fellowship
```

> **Atenção (remoção do acesso local):** após concluir os testes locais (ou antes de apresentar em produção), remova a confiança ao usuário de desenvolvimento fazendo um novo deploy sem `principalDev`:
> `npx --workspace=@app/infra cdk deploy CarteiraStack --profile joao_fellowship`

## 5. Consultar endereço, abastecer no faucet e fazer a primeira compra

1. **Descobrir o endereço público derivado do KMS:**

   ```powershell
   $env:AWS_PROFILE = "joao_fellowship"
   npx tsx scripts/carteira-endereco.ts
   ```

2. **Abastecer com USDC de teste (faucet da Circle):**
   - Acesse [https://faucet.circle.com/](https://faucet.circle.com/)
   - Selecione **USDC** e rede **Base Sepolia**
   - Cole o `endereco` exibido acima e solicite os tokens de teste.
   - Confirme o saldo rodando novamente `npx tsx scripts/carteira-endereco.ts`.

3. **Executar a primeira compra x402 (assumindo `PagamentoRole`):**

   ```powershell
   $env:PAGAMENTO_ROLE_ARN = "arn:aws:iam::SUA_CONTA:role/..." # output PagamentoRoleArn
   npx tsx scripts/compra-simples.ts https://eq7ubo4lnk.execute-api.us-east-1.amazonaws.com/agregador/cupons?sku=fone-bt-x1 --confirmar
   ```

   Guarde o `txHash` e o link do BaseScan exibidos no terminal.
