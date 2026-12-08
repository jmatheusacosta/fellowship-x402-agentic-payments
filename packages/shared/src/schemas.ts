import { z } from 'zod';
import { LOJA_IDS, REGIOES, SKUS } from './tipos.js';

export const LojaIdSchema = z.enum(LOJA_IDS);
export const SkuSchema = z.enum(SKUS);
export const RegiaoSchema = z.enum(REGIOES);

const REGEX_CEP = /^(\d{5})-?(\d{3})$/;

/** Valida CEP brasileiro (8 dígitos, com ou sem hífen) e normaliza para 8 dígitos. */
export const CepSchema = z
  .string()
  .trim()
  .regex(REGEX_CEP, 'CEP deve ter 8 dígitos (ex.: 01310100 ou 01310-100)')
  .transform((valor) => valor.replace('-', ''));

export const ItemCarrinhoSchema = z.object({
  sku: SkuSchema,
  quantidade: z.number().int().min(1).max(10),
});

export const PerfilClienteSchema = z.object({
  primeiraCompraEm: z.array(LojaIdSchema),
});

export const CatalogoQuerySchema = z.object({
  sku: SkuSchema.optional(),
  cep: CepSchema.optional(),
});

export const AgregadorCuponsQuerySchema = z.object({
  sku: SkuSchema.optional(),
  loja: LojaIdSchema.optional(),
});

export const LojaCuponsAplicaveisReqSchema = z.object({
  loja: LojaIdSchema,
  itens: z.array(ItemCarrinhoSchema).min(1),
  perfil: PerfilClienteSchema,
});

export const OfertaEntregaReqSchema = z.object({
  loja: LojaIdSchema,
  itens: z.array(ItemCarrinhoSchema).min(1),
});

export const EntregasCotacoesReqSchema = z.object({
  cep: CepSchema,
  ofertas: z.array(OfertaEntregaReqSchema).min(1).max(3),
});

export const ErroValidacaoSchema = z.object({
  erro: z.string(),
  detalhes: z.array(z.string()),
});

export const SaudeRespSchema = z.object({
  status: z.literal('ok'),
  versao: z.string(),
});

export const OfertaPublicaCatalogoSchema = z.object({
  loja: LojaIdSchema,
  precoCentavos: z.number().int().nonnegative(),
  freteGratis: z.boolean(),
  retiradaDisponivel: z.boolean(),
});

export const ProdutoCatalogoSchema = z.object({
  sku: SkuSchema,
  nome: z.string(),
  elegivelCupom: z.boolean(),
  ofertas: z.array(OfertaPublicaCatalogoSchema),
  atualizadoEm: z.string(),
});

export const CupomPublicoRespSchema = z.object({
  codigo: z.string(),
  loja: LojaIdSchema,
  tipo: z.enum(['percentual', 'fixo']),
  valor: z.number().int().positive(),
  regras: z.string(),
  validoAte: z.string(),
});

export const AgregadorCuponsRespSchema = z.object({
  cupons: z.array(CupomPublicoRespSchema),
  atualizadoEm: z.string(),
  aviso: z.string(),
});

export const CupomAplicadoSchema = z.object({
  codigo: z.string(),
  descontoCentavos: z.number().int().nonnegative(),
});

export const LojaCuponsAplicaveisRespSchema = z.object({
  loja: LojaIdSchema,
  cupom: CupomAplicadoSchema.nullable(),
  subtotalCentavos: z.number().int().nonnegative(),
  subtotalComDescontoCentavos: z.number().int().nonnegative(),
  consultadoEm: z.string(),
});

export const CotacaoLojaSchema = z.object({
  loja: LojaIdSchema,
  freteCentavos: z.number().int().nonnegative(),
  prazoDiasUteis: z.number().int().positive(),
});

export const EntregasCotacoesRespSchema = z.object({
  cep: CepSchema,
  regiao: RegiaoSchema,
  cotacoes: z.array(CotacaoLojaSchema),
});

export type CatalogoQuery = z.infer<typeof CatalogoQuerySchema>;
export type AgregadorCuponsQuery = z.infer<typeof AgregadorCuponsQuerySchema>;
export type LojaCuponsAplicaveisReq = z.infer<typeof LojaCuponsAplicaveisReqSchema>;
export type EntregasCotacoesReq = z.infer<typeof EntregasCotacoesReqSchema>;
export type ProdutoCatalogo = z.infer<typeof ProdutoCatalogoSchema>;
export type CupomPublicoResp = z.infer<typeof CupomPublicoRespSchema>;
export type AgregadorCuponsResp = z.infer<typeof AgregadorCuponsRespSchema>;
export type LojaCuponsAplicaveisResp = z.infer<typeof LojaCuponsAplicaveisRespSchema>;
export type EntregasCotacoesResp = z.infer<typeof EntregasCotacoesRespSchema>;
