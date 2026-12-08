export const REDE_BASE_SEPOLIA = 'eip155:84532' as const;
export const CHAIN_ID = 84532;
export const USDC_BASE_SEPOLIA: `0x${string}` = '0x036CbD53842c5426634e7929541eC2318f3dCF7e';

/** Monta a URL do explorer Base Sepolia para o hash de transação informado. */
export function urlExplorer(txHash: string): string {
  return `https://sepolia.basescan.org/tx/${txHash}`;
}
