# Pagamentos Agênticos com x402 (Trilha Compras)

Sistema em TypeScript de um agente comprador (buyer) baseado em Amazon Bedrock que consulta catálogos gratuitos e decide quando comprar informações pagas (cupons aplicáveis e cotações de frete) de um vendedor (seller) via protocolo x402 em Base Sepolia (`eip155:84532`), respeitando um teto de gasto por tarefa controlado exclusivamente pelo backend e assinando autorizações EIP-3009 com AWS KMS.

## Começando

### Requisitos

- **Node.js** `24` (ver `.nvmrc`)
- **npm** `11`

### Instalação e verificação

```powershell
npm ci
npm run check
```

O comando `npm run check` executa em sequência: verificação de formatação (Prettier), lint (ESLint), checagem de tipos (TypeScript estrito), testes unitários com cobertura mínima (Vitest) e síntese de infraestrutura quando disponível.
