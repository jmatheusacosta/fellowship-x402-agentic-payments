#!/usr/bin/env bash
# Aplica .github/rulesets/main.json ao repositório (cria ou atualiza o ruleset "main").
# Rulesets como código: altere o JSON em um PR e depois rode este script (precisa de `gh` com permissão admin).
set -euo pipefail

file="$(dirname "$0")/../.github/rulesets/main.json"
repo="${1:-$(gh repo view --json nameWithOwner --jq .nameWithOwner)}"
name="$(jq -r .name "$file")"

id="$(gh api "repos/$repo/rulesets" --jq ".[] | select(.name == \"$name\") | .id")"

if [[ -n "$id" ]]; then
  echo "Updating ruleset '$name' ($id) on $repo"
  gh api --method PUT "repos/$repo/rulesets/$id" --input "$file" > /dev/null
else
  echo "Creating ruleset '$name' on $repo"
  gh api --method POST "repos/$repo/rulesets" --input "$file" > /dev/null
fi
echo "Done: https://github.com/$repo/rules"
