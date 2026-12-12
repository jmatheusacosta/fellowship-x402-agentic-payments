import { REDE_BASE_SEPOLIA } from '@app/shared';
import { z } from 'zod';
import { CDP_FACILITATOR_URL, type CredenciaisCdp } from './cdp-auth.js';

const REGEX_ENDERECO_EVM = /^0x[0-9a-fA-F]{40}$/;
const REGEX_DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;
const FACILITADOR_PUBLICO_PADRAO = 'https://x402.org/facilitator';

const ConfigEnvSchema = z
  .object({
    PORTA: z.coerce.number().int().min(1).max(65535).default(4021),
    SELLER_PAY_TO: z
      .string()
      .regex(REGEX_ENDERECO_EVM, 'SELLER_PAY_TO deve ser um endereço EVM válido (0x + 40 hex)')
      .default('0x0000000000000000000000000000000000000001'),
    X402_FACILITATOR_URL: z.url().optional(),
    X402_NETWORK: z.string().min(1).default(REDE_BASE_SEPOLIA),
    DATA_REFERENCIA: z
      .string()
      .regex(REGEX_DATA_ISO, 'DATA_REFERENCIA deve ser YYYY-MM-DD')
      .optional(),
    CDP_API_KEY_ID: z.string().min(1).optional(),
    CDP_API_KEY_SECRET: z.string().min(1).optional(),
    CDP_SSM_PARAM_NAME: z
      .string()
      .min(2)
      .startsWith('/', 'CDP_SSM_PARAM_NAME deve começar com "/"')
      .optional(),
  })
  .superRefine((val, ctx) => {
    const temId = Boolean(val.CDP_API_KEY_ID);
    const temSecret = Boolean(val.CDP_API_KEY_SECRET);
    if (temId !== temSecret) {
      ctx.addIssue({
        code: 'custom',
        message: 'CDP_API_KEY_ID e CDP_API_KEY_SECRET devem ser informados juntos',
        path: [temId ? 'CDP_API_KEY_SECRET' : 'CDP_API_KEY_ID'],
      });
    }
  });

export interface ConfigSeller {
  porta: number;
  payTo: `0x${string}`;
  facilitatorUrl: string;
  rede: string;
  dataReferencia?: string | undefined;
  cdpCredenciais?: CredenciaisCdp | undefined;
  cdpSsmParamName?: string | undefined;
}

/** Lê e valida as variáveis de ambiente do seller com valores padrão seguros para desenvolvimento local. */
export function lerConfig(env: Record<string, string | undefined> = process.env): ConfigSeller {
  const parsed = ConfigEnvSchema.parse(env);
  const cdpCredenciais =
    parsed.CDP_API_KEY_ID && parsed.CDP_API_KEY_SECRET
      ? { apiKeyId: parsed.CDP_API_KEY_ID, apiKeySecret: parsed.CDP_API_KEY_SECRET }
      : undefined;
  const usaCdp = Boolean(cdpCredenciais ?? parsed.CDP_SSM_PARAM_NAME);
  const facilitatorUrl =
    parsed.X402_FACILITATOR_URL ?? (usaCdp ? CDP_FACILITATOR_URL : FACILITADOR_PUBLICO_PADRAO);

  return {
    porta: parsed.PORTA,
    payTo: parsed.SELLER_PAY_TO as `0x${string}`,
    facilitatorUrl,
    rede: parsed.X402_NETWORK,
    dataReferencia: parsed.DATA_REFERENCIA,
    cdpCredenciais,
    cdpSsmParamName: parsed.CDP_SSM_PARAM_NAME,
  };
}
