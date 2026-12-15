# A pipeline é a arquitetura: onde cada camada vive neste repositório

Mapa entre as camadas de qualidade e segurança do projeto e os arquivos deste repositório.

| Camada                       | O que garante                                                                   | Onde está                                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 1 · Local                    | formatação, lint, tipos, segredos, workflows e mensagem de commit antes do push | [`.pre-commit-config.yaml`](../.pre-commit-config.yaml)                                          |
| 2 · Portão do PR             | formatação, lint, tipos, testes + cobertura ≥ 80%, synth                        | [`pr.yml`](../.github/workflows/pr.yml) jobs `quality` e `infra`                                 |
| 2 · Título do PR             | Conventional Commits                                                            | [`pr-hygiene.yml`](../.github/workflows/pr-hygiene.yml) job `pr-title`                           |
| 2 · Tamanho do PR            | label `size/*`, só aviso                                                        | [`pr-hygiene.yml`](../.github/workflows/pr-hygiene.yml) job `pr-size`                            |
| 2 · Regras de merge          | checks obrigatórios, 1 aprovação, CODEOWNERS (protege a branch padrão `main`)   | [`rulesets/main.json`](../.github/rulesets/main.json), [`CODEOWNERS`](../.github/CODEOWNERS)     |
| 3A · Dependências            | PRs agrupados, cooldown, security imediato                                      | [`dependabot.yml`](../.github/dependabot.yml), [`.npmrc`](../.npmrc), job `dependency-review`    |
| 3B · cdk-nag                 | segurança da infra no synth                                                     | [`infra/bin/app.ts`](../infra/bin/app.ts), [`infra/test/nag.test.ts`](../infra/test/nag.test.ts) |
| 3C · SAST                    | Semgrep em todo PR, CodeQL                                                      | job `semgrep`, [`.semgrep/`](../.semgrep/), [`codeql.yml`](../.github/workflows/codeql.yml)      |
| 3C · Segredos                | gitleaks local e na CI                                                          | pre-commit `gitleaks`, job `secrets`                                                             |
| CI como superfície de ataque | actions por SHA, permissões mínimas, sem injeção                                | job `workflows` (zizmor), `permissions:` em cada workflow                                        |
| 4 · Review                   | humano com checklist de risco (IAM/KMS, supressões, contrato x402)              | [`pull_request_template.md`](../.github/pull_request_template.md)                                |
| 5 · Deploy                   | manual pelo terminal (proibido via CI/CD pelo desafio)                          | `cdk deploy` executado apenas localmente pelo mantenedor                                         |

## Checks obrigatórios

Os nomes abaixo são os `context` exigidos pelo ruleset da branch padrão (`main`). Renomear um job quebra o merge: mude os dois juntos.

| Check               | Ferramenta                                                                            | Bloqueia?                       |
| ------------------- | ------------------------------------------------------------------------------------- | ------------------------------- |
| `quality`           | Prettier · ESLint (`strictTypeChecked`) · `tsc --noEmit` · Vitest com cobertura ≥ 80% | Sim                             |
| `infra`             | `cdk synth` com cdk-nag `AwsSolutionsChecks`                                          | Sim                             |
| `semgrep`           | `p/default` + regras de `.semgrep/`                                                   | Só severidade `ERROR`           |
| `secrets`           | gitleaks no histórico                                                                 | Sim                             |
| `workflows`         | zizmor                                                                                | Sim                             |
| `dependency-review` | dependência nova com vulnerabilidade                                                  | Só `high` ou acima              |
| `pr-title`          | Conventional Commits                                                                  | Sim                             |
| `pr-size`           | label de tamanho                                                                      | Não, só aviso                   |
| `codeql (...)`      | CodeQL `security-extended`                                                            | Não (anotação no Code Scanning) |

## Exceções: sempre no código, sempre com motivo

- **cdk-nag** (v3): `Validations.of(construct).acknowledge({ id: 'AwsSolutions-IAM5[Resource::...]', reason })`.
  Prefira o ID granular (`RuleId[FindingId]`): o ID base suprime todos os achados da regra no construct.
- **Semgrep**: `// nosemgrep: <rule-id>` na linha, com um comentário explicando o porquê.
- **zizmor**: `# zizmor: ignore[<audit>]` com justificativa, como em `pr-hygiene.yml`.

Toda exceção passa por review; `CODEOWNERS` exige aprovação do dono para `.github/`, `.semgrep/`, `infra/`, `packages/buyer/` e `packages/shared/`.

## Supply chain

- Lockfile na raiz (`package-lock.json`) versionado, `npm ci --ignore-scripts` na CI.
- [`.npmrc`](../.npmrc): `save-exact=true`, `ignore-scripts=true` (bloqueia scripts `postinstall` de pacotes de terceiros) e `min-release-age=3`.
- Dependabot na raiz (`/`): agrupa `aws-cdk`, `@x402/*`, `@aws-sdk/*`, `dev-tooling` e `runtime` semanalmente com cooldown de 7 dias (14 para major). Atualizações de segurança chegam imediatamente.
- Actions fixadas por SHA (com a tag em comentário), imagem do Semgrep fixada por digest.

## Ativando no GitHub (uma vez)

> O ruleset em [`.github/rulesets/main.json`](../.github/rulesets/main.json) protege a branch padrão (`main`).

1. Após o primeiro PR rodar os checks uma vez, aplicar o ruleset: `bash scripts/apply-ruleset.sh` (precisa de `gh` com permissão admin).
2. Settings → Code security: ligar **Dependabot alerts/security updates**, **Secret scanning** e **Push protection**.
3. Settings → General → Pull Requests: permitir só _squash merge_ na `main` (o título do PR vira a mensagem do commit).
