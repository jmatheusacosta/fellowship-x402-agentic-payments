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

### Facilitador oficial Coinbase CDP (recomendado)

Caso o facilitador público (`https://x402.org/facilitator`) esteja sem gás na Base Sepolia, use o facilitador oficial da **Coinbase Developer Platform (CDP)** (`https://api.cdp.coinbase.com/platform/v2/x402`, 1.000 liquidações/mês grátis).

1. Crie uma **Secret API Key** gratuita em [https://portal.cdp.coinbase.com/](https://portal.cdp.coinbase.com/) (`API Keys` → `Create API key`).
2. **Nunca** salve a chave no repositório nem em contexto CDK. Grave as credenciais em um parâmetro `SecureString` no **AWS SSM Parameter Store** (gratuito no tier Standard):

```powershell
$credenciais = (@{ apiKeyId = "SEU_CDP_API_KEY_ID"; apiKeySecret = "SEU_CDP_API_KEY_SECRET" } | ConvertTo-Json -Compress)
aws ssm put-parameter `
  --name "/x402/seller/cdp-credentials" `
  --type SecureString `
  --value ($credenciais -replace '"', '\"') `
  --overwrite `
  --profile joao_fellowship
```

3. Faça o deploy da `SellerStack` apontando para o nome do parâmetro (a stack ajusta automaticamente `X402_FACILITATOR_URL` para a CDP e concede `ssm:GetParameter` restrito apenas a esse ARN):

```powershell
npx --workspace=@app/infra cdk deploy SellerStack `
  -c sellerPayTo=0xSEU_ENDERECO_PUBLICO `
  -c cdpSsmParamName=/x402/seller/cdp-credentials `
  --profile joao_fellowship
```

> Para testar **localmente** sem deploy, defina `CDP_API_KEY_ID` e `CDP_API_KEY_SECRET` na sessão do PowerShell antes de iniciar `npm run start --workspace=@app/seller`.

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

## 6. Deploy do BuyerStack (API autenticada + Worker + Cognito)

1. **Publicar `BuyerStack`** (informando `sellerApiUrl` e `sellerPayTo` da F04):

   ```powershell
   npx --workspace=@app/infra cdk deploy BuyerStack `
     -c sellerApiUrl=https://SUA_SELLER_API_URL `
     -c sellerPayTo=0xSEU_ENDERECO_SELLER `
     --profile joao_fellowship
   ```

   Anote os outputs `BuyerApiUrl`, `UserPoolId` e `UserPoolClientId`.

2. **Convidar seu usuário no Cognito** (auto-cadastro está desativado):

   ```powershell
   aws cognito-idp admin-create-user `
     --user-pool-id <UserPoolId> `
     --username <seu-email> `
     --user-attributes Name=email,Value=<seu-email> Name=email_verified,Value=true `
     --desired-delivery-mediums EMAIL `
     --profile joao_fellowship
   ```

   O usuário receberá uma senha temporária por e-mail e deverá definir uma nova senha no primeiro login.

3. **Remover acesso local (`principalDev`) quando não precisar mais de scripts locais:**

   ```powershell
   npx --workspace=@app/infra cdk deploy CarteiraStack --profile joao_fellowship
   ```

## 7. Frontend SmartCart (`packages/web`): validação local e deploy futuro na AWS

Na conta sandbox atual, o deploy da `WebStack` no CloudFront encontra-se bloqueado pela Service Control Policy (SCP) `p-cwpx03lm` (`cloudfront:CreateOriginAccessControl` e `AWS::CloudFront::ResponseHeadersPolicy`). O bundle gerado por `npm run build -w @app/web` e o template CDK já estão 100% prontos e validados.

### Opção 1 · Modo local apontando para as APIs reais da AWS (recomendado agora)

1. Copie `packages/web/public/config.exemplo.json` para `packages/web/public/config.json` (arquivo ignorado localmente se desejar não versionar) com os outputs reais da `BuyerStack` e `SellerStack`.
2. Inicie o servidor local do Vite:
   ```powershell
   npm run dev -w @app/web
   ```
3. Acesse `http://localhost:5173`, faça login com seu usuário convidado do Cognito e execute os cenários diretamente contra a AWS.

### Opção 2 · Modo demonstração local (dados simulados, sem login AWS)

```powershell
npm run dev:mock -w @app/web
```

Exibe um banner explícito de modo demonstração no topo e utiliza dados simulados em memória (`import.meta.env.DEV && import.meta.env.MODE === 'mock'`), sendo removido automaticamente da build de produção.

### Opção 3 · Deploy futuro da `WebStack` (quando o CloudFront estiver liberado)

```powershell
npm run build -w @app/web
npx --workspace=@app/infra cdk deploy WebStack `
  -c buyerApiUrl=https://mudfi2zxy7.execute-api.us-east-1.amazonaws.com `
  -c userPoolId=us-east-1_oszBUnJm0 `
  -c userPoolClientId=rgh3lf6kjlv5q1h4sgt0gcvn1 `
  -c sellerApiUrl=https://eq7ubo4lnk.execute-api.us-east-1.amazonaws.com `
  --profile joao_fellowship
```

Em seguida, adicione a `WebUrl` retornada pelo CloudFront em `corsOrigins` da `BuyerStack`.
