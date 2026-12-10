import { REDE_BASE_SEPOLIA } from '@app/shared';
import type { FacilitatorClient } from '@x402/core/server';
import type {
  PaymentPayload,
  PaymentRequired,
  PaymentRequirements,
  SettleResponse,
  SupportedResponse,
  VerifyResponse,
} from '@x402/core/types';
import type { Hono } from 'hono';

export const PAYER_TESTE = '0x00000000000000000000000000000000000000aa';
export const TX_HASH_TESTE = '0x1111111111111111111111111111111111111111111111111111111111111111';

export class FacilitatorFalso implements FacilitatorClient {
  public verifyChamadas = 0;
  public settleChamadas = 0;
  public deveAprovar = true;

  getSupported(): Promise<SupportedResponse> {
    return Promise.resolve({
      kinds: [{ x402Version: 2, scheme: 'exact', network: REDE_BASE_SEPOLIA }],
      extensions: [],
      signers: {},
    });
  }

  verify(): Promise<VerifyResponse> {
    this.verifyChamadas += 1;
    if (!this.deveAprovar) {
      return Promise.resolve({ isValid: false, invalidReason: 'assinatura_invalida' });
    }
    return Promise.resolve({ isValid: true, payer: PAYER_TESTE });
  }

  settle(
    _paymentPayload: PaymentPayload,
    paymentRequirements: PaymentRequirements,
  ): Promise<SettleResponse> {
    this.settleChamadas += 1;
    if (!this.deveAprovar) {
      return Promise.resolve({
        success: false,
        errorReason: 'settle_recusado',
        transaction: '',
        network: paymentRequirements.network,
      });
    }
    return Promise.resolve({
      success: true,
      transaction: TX_HASH_TESTE,
      network: paymentRequirements.network,
      payer: PAYER_TESTE,
    });
  }
}

export function decodificarPaymentRequired(valor: string | null): PaymentRequired {
  if (!valor) {
    throw new Error('Cabeçalho PAYMENT-REQUIRED ausente na resposta');
  }
  const json = Buffer.from(valor, 'base64').toString('utf8');
  return JSON.parse(json) as PaymentRequired;
}

export function decodificarPaymentResponse(valor: string | null): SettleResponse {
  if (!valor) {
    throw new Error('Cabeçalho PAYMENT-RESPONSE ausente na resposta');
  }
  const json = Buffer.from(valor, 'base64').toString('utf8');
  return JSON.parse(json) as SettleResponse;
}

export function criarCabecalhoPaymentSignature(paymentRequired: PaymentRequired): string {
  const accepted = paymentRequired.accepts[0];
  if (!accepted) {
    throw new Error('PaymentRequired sem opções em accepts');
  }
  const payload: PaymentPayload = {
    x402Version: 2,
    resource: paymentRequired.resource,
    accepted,
    payload: {
      authorization: {
        from: PAYER_TESTE,
        to: accepted.payTo,
        value: accepted.amount,
        validAfter: '0',
        validBefore: '9999999999',
        nonce: '0x0000000000000000000000000000000000000000000000000000000000000001',
      },
      signature: '0xdeadbeef',
    },
  };
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
}

/** Executa o fluxo 402 -> PAYMENT-SIGNATURE -> 200 contra o app Hono em memória. */
export async function requisitarComPagamento(
  app: Hono,
  url: string,
  init?: RequestInit,
): Promise<Response> {
  const primeira = await app.request(url, init);
  if (primeira.status !== 402) {
    return primeira;
  }
  const paymentRequired = decodificarPaymentRequired(primeira.headers.get('PAYMENT-REQUIRED'));
  const assinatura = criarCabecalhoPaymentSignature(paymentRequired);
  const headers = new Headers(init?.headers);
  headers.set('PAYMENT-SIGNATURE', assinatura);
  return app.request(url, { ...init, headers });
}
