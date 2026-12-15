# Evidência · Ofertas HTTP 402 do Seller na AWS

Comando executado contra a `SellerApiUrl` publicada (`https://eq7ubo4lnk.execute-api.us-east-1.amazonaws.com`):

```powershell
npx tsx scripts/ver-402.ts https://eq7ubo4lnk.execute-api.us-east-1.amazonaws.com
```

## Respostas obtidas

- **`GET /agregador/cupons`** → HTTP `402`
  - `network`: `eip155:84532` (Base Sepolia)
  - `asset`: `0x036CbD53842c5426634e7929541eC2318f3dCF7e` (USDC)
  - `amount`: `10000` (`0.01 USDC`)
  - `payTo`: `0xe25bF5eD3Ff9b5B2b43aaf64948D2fe3bECbB26F`
- **`POST /loja/cupons/aplicaveis`** → HTTP `402`
  - `network`: `eip155:84532`
  - `asset`: `0x036CbD53842c5426634e7929541eC2318f3dCF7e`
  - `amount`: `30000` (`0.03 USDC`)
  - `payTo`: `0xe25bF5eD3Ff9b5B2b43aaf64948D2fe3bECbB26F`
- **`POST /entregas/cotacoes`** → HTTP `402`
  - `network`: `eip155:84532`
  - `asset`: `0x036CbD53842c5426634e7929541eC2318f3dCF7e`
  - `amount`: `20000` (`0.02 USDC`)
  - `payTo`: `0xe25bF5eD3Ff9b5B2b43aaf64948D2fe3bECbB26F`
