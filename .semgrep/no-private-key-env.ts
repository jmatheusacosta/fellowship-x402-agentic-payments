// Fixture para `semgrep --test .semgrep/`: linhas `ruleid:` devem casar; `ok:` não devem.
declare function privateKeyToAccount(key: string | undefined): unknown;

// ruleid: no-private-key-env
privateKeyToAccount(process.env.EVM_KEY);

// ruleid: no-private-key-env
const pk = process.env.BUYER_PRIVATE_KEY;

// ruleid: no-private-key-env
const pk2 = process.env.PRIVATE_KEY;

// ok: no-private-key-env
const kmsKeyId = process.env.BUYER_KMS_KEY_ID;

export { pk, pk2, kmsKeyId };
