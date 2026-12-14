# Evidências na AWS — Trilha Compras (x402 + Bedrock + KMS)

Este diretório reúne as evidências reproduzíveis do funcionamento completo na AWS (`us-east-1` + Base Sepolia `eip155:84532`).

## Índice

- [x402 · Respostas HTTP 402 do seller](x402-ofertas-402.md)
- [Base Sepolia · Primeira compra confirmada via KMS](compra-confirmada.md)
- [Segurança · Teste de acesso 401 sem token](acesso-401.md) _(gerado por `scripts/evidencias/teste-acesso.ts`)_
- Cenários canônicos _(gerados por `scripts/evidencias/cenarios.ts`)_:
  - `cenario-c1.md` — Compra útil (Loja A vence por R$ 200,00, gasto `0.05 USDC`)
  - `cenario-c1b.md` — Condição alterada CEP Sul `80010-000` (Loja B vence por R$ 195,00, gasto `0.05 USDC`)
  - `cenario-c1c.md` — Retirada na loja (dispensa frete, Loja B vence por R$ 180,00, gasto `0.03 USDC`)
  - `cenario-c2.md` — Teto insuficiente (`0.03 USDC` bloqueia cotação de frete `TETO_INSUFICIENTE`)
  - `cenario-c3.md` — Dados gratuitos suficientes (`mouse-m3`, gasto `0 USDC`)
  - `cenario-c4.md` — Compras desativadas (`teto 0`, gasto `0 USDC`)

## Como reproduzir (com conta convidada no Cognito)

1. **Fazer login na CLI remota** (a senha é pedida no terminal sem eco e apenas os tokens ficam em `~/.config/x402-compras/sessao.json`):
   ```powershell
   npx tsx packages/buyer/src/cli/remota.ts login --email seu-email@exemplo.com
   ```
2. **Rodar uma tarefa pela CLI com teto explícito:**
   ```powershell
   npx tsx packages/buyer/src/cli/remota.ts executar --teto 0.05 "Onde o fone-bt-x1 sai mais barato com entrega para o CEP 01310-100? É minha primeira compra na loja B."
   ```
3. **Executar o teste de acesso (401 sem token):**
   ```powershell
   npx tsx scripts/evidencias/teste-acesso.ts
   ```
4. **Executar todos os cenários canônicos na AWS:**
   ```powershell
   npx tsx scripts/evidencias/cenarios.ts
   ```
