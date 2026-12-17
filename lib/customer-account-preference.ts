export const customerDefaultAccountChangedEvent = "customer-default-account-changed";
export const customerBaseCurrencyChangedEvent = "customer-base-currency-changed";

export function customerDefaultAccountStorageKey(loginId: string) {
  return `surecrest-default-account:${loginId}`;
}

export function customerBaseCurrencyStorageKey(loginId: string) {
  return `surecrest-base-currency:${loginId}`;
}
