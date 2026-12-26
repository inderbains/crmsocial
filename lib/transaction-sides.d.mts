export type SideDeal = {
  id: string; user_id: string; kind: string; representation?: string | null;
  review_status: string; rv_stage?: string | null; rv_completed_date?: string | null;
  rv_deleted_at?: string | null;
};
export type SideTotals = { buyer: number; seller: number; unknown: number; total: number };
export function transactionSide(representation?: string | null): string;
export function completedSideTotals(deals: SideDeal[], from: string, to: string, today: string): SideTotals;
export function matchesTransactionReference(deal: {address: string; kind: string; transaction_number: number | string | null}, query: string): boolean;
