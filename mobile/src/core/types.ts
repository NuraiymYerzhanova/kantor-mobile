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
export type ChangeType = 'FUND' | 'BUY' | 'SELL';
export interface Transaction {
  id: string; operationId: string; type: ChangeType; currency: string;
  amount: string; plnAmount: string; appliedRate: string | null; accountVersion: number; createdAt: string;
}
export interface Transactions { accountVersion: number; asOf: string; transactions: Transaction[] }
export interface Outcome {
  operationId: string; status: 'COMPLETED' | 'REJECTED';
  rejectCode: 'INSUFFICIENT_FUNDS' | 'RATE_CHANGED' | 'AMOUNT_TOO_SMALL' | null;
  transaction: Transaction | null;
}

/** What the user asked for. The rate belongs to the request: the user agreed to that rate only. */
export type ChangeRequest =
  | { type: 'FUND'; amount: string }
  | { type: 'BUY' | 'SELL'; currency: string; amount: string; rateId: string };

/** A dated copy of server data on the phone. */
export interface Snapshot<T = unknown> {
  key: string; data: T; accountVersion: number | null; fetchedAt: number;
}

export type OperationState = 'SENDING' | 'UNCONFIRMED';
/** A change that was sent, or may have been sent, and whose outcome is not known yet. */
export interface PendingOperation {
  operationId: string; userId: string; request: ChangeRequest; state: OperationState; createdAt: number;
}
