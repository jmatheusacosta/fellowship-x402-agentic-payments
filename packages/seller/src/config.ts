import { REDE_BASE_SEPOLIA } from '@app/shared';
import { z } from 'zod';

const REGEX_ENDERECO_EVM = /^0x[0-9a-fA-F]{40}$/;
const REGEX_DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

const ConfigEnvSchema = z.object({
  PORTA: z.coerce.number().int().min(1).max(65535).default(4021),
  SELLER_PAY_TO: z
    .string()
    .regex(REGEX_ENDERECO_EVM, 'SELLER_PAY_TO deve ser um endereço EVM válido (0x + 40 hex)')
    .default('0x0000000000000000000000000000000000000001'),
  X402_FACILITATOR_URL: z.url().default('https://x402.org/facilitator'),
  X402_NETWORK: z.string().min(1).default(REDE_BASE_SEPOLIA),
  DATA_REFERENCIA: z
    .string()
    .regex(REGEX_DATA_ISO, 'DATA_REFERENCIA deve ser YYYY-MM-DD')
    .optional(),
});

export interface ConfigSeller {
  porta: number;
  payTo: `0x${string}`;
  facilitatorUrl: string;
  rede: string;
  dataReferencia?: string | undefined;
}

/** Lê e valida as variáveis de ambiente do seller com valores padrão seguros para desenvolvimento local. */
export function lerConfig(env: Record<string, string | undefined> = process.env): ConfigSeller {
  const parsed = ConfigEnvSchema.parse(env);
  return {
    porta: parsed.PORTA,
    payTo: parsed.SELLER_PAY_TO as `0x${string}`,
    facilitatorUrl: parsed.X402_FACILITATOR_URL,
    rede: parsed.X402_NETWORK,
    dataReferencia: parsed.DATA_REFERENCIA,
  };
}
