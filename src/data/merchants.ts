export const MERCHANT_NAMES = ['Mimi', 'Bram', 'Odette', 'Gus', 'Pip'] as const;

export function getMerchantName(merchantId: number | undefined): string {
  return MERCHANT_NAMES[merchantId ?? 0] ?? MERCHANT_NAMES[0];
}

export function getMerchantTextureKey(merchantId: number | undefined): string {
  const id = merchantId ?? 0;
  return id > 0 && id < MERCHANT_NAMES.length ? `obj_merchant_${id}` : 'obj_merchant';
}
