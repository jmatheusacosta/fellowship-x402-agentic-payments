# Instruções para agentes de código

## Visão do projeto

Este repositório implementa um sistema de **pagamentos agênticos com protocolo x402** na trilha **Compras**.
Um agente comprador (buyer), baseado em Amazon Bedrock, consulta dados gratuitos de catálogo e decide quando comprar informações pagas (cupons e cotações de frete) de um vendedor (seller) usando USDC de teste na rede Base Sepolia (`eip155:84532`), sob um teto de gasto por tarefa controlado exclusivamente pelo backend.

## Estrutura de pastas

```text
.
├── config/          # Exemplos de configuração com valores fictícios (sem segredos)
├── docs/            # Documentação de arquitetura, pipeline e evidências
├── infra/           # Infraestrutura como código (AWS CDK em TypeScript + cdk-nag)
├── packages/
│   ├── shared/      # Domínio, schemas Zod, dados fictícios e helpers monetários
│   ├── seller/      # API Hono com rotas gratuitas e rotas protegidas por x402
│   ├── buyer/       # Carteira AWS KMS, guarda de orçamento, agente Bedrock e CLI
│   └── web/         # Interface web React + Vite com login Cognito
└── scripts/         # Utilitários de setup, análise econômica e avaliação de KPI
```

## Comandos principais

- Instalar dependências de forma reprodutível: `npm ci`
- Validar formatação, lint, tipos, testes (cobertura mínima de 80%) e synth: `npm run check`
- Formatar arquivos: `npm run format`

## Convenções de commit e qualidade

- Use **Conventional Commits em português**, com descrição no imperativo da 3ª pessoa do presente, minúscula e sem ponto final (ex.: `feat(seller): adiciona rota paga de cupons`).
- Nunca use `--no-verify` para pular hooks de qualidade.
- Nunca faça `cdk deploy` ou deploy automático via CI/CD; deploys na AWS são sempre manuais pelo usuário.
- TypeScript deve permanecer estrito (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`), sem `any` explícito ou `@ts-ignore`.
- Toda supressão de regra (ESLint, cdk-nag, Semgrep) deve estar no código com justificativa explícita.

## Regras de segurança

1. **Nenhuma chave privada** em variáveis de ambiente, arquivos, Git, prompts ou logs. A carteira do buyer assina exclusivamente via AWS KMS (`secp256k1`); testes unitários usam apenas chaves efêmeras em memória.
2. **Sem segredos no repositório:** Bedrock e KMS usam IAM roles; Cognito usa app client público sem secret.
3. **Teto controlado apenas pelo backend:** nenhuma ferramenta exposta ao LLM pode receber ou alterar o teto da tarefa.
4. **Validar antes de assinar:** sempre verificar rede (`eip155:84532`), ativo (USDC Base Sepolia), destinatário (`payTo` esperado), valor exato e saldo disponível antes de chamar o KMS.
5. **Logs sem dados sensíveis:** nunca registrar tokens JWT, cabeçalho `Authorization` ou payload completo de `PAYMENT-SIGNATURE`.
6. **IAM mínimo:** `kms:Sign` e `kms:GetPublicKey` restritos à role do worker na política da chave.
