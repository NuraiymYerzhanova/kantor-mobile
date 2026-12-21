// The shapes that the web service returns (docs/api/openapi.yaml).
export interface User { id: string; email: string; displayName: string }
export interface Session { token: string; expiresAt: string; user: User }
export interface Rate { rateId: string; code: string; name: string; bid: string; ask: string }
export interface Rates {
  tableNo: string; effectiveDate: string; checkedAt: string; tradable: boolean; rates: Rate[];
}
export interface RateHistory { code: string; rates: { effectiveDate: string; bid: string; ask: string }[] }
export interface Wallets {
  accountVersion: number; asOf: string; wallets: { currency: string; balance: string }[];
}
export interface Transaction {
  id: string; operationId: string; type: 'FUND' | 'BUY' | 'SELL'; currency: string;
  amount: string; plnAmount: string; appliedRate: string | null; accountVersion: number; createdAt: string;
}
export interface Transactions { accountVersion: number; asOf: string; transactions: Transaction[] }
export interface Outcome {
  operationId: string; status: 'COMPLETED' | 'REJECTED'; rejectCode: string | null; transaction: Transaction | null;
}
