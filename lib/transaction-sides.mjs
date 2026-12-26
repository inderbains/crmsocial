// Production is measured by recorded representation, not the commission split.
export function transactionSide(representation) {
  if (representation === 'listing') return 'Seller side';
  if (representation === 'selling') return 'Buyer side';
  return 'Side not recorded';
}
export function completedSideTotals(deals, from, to, today) {
  const result = { buyer: 0, seller: 0, unknown: 0, total: 0 };
  const seen = new Set();
  for (const deal of deals) {
    if (deal.kind !== 'Sale' || deal.review_status !== 'Approved' ||
        !['Completed', 'Archived'].includes(deal.rv_stage) ||
        deal.rv_deleted_at || !deal.rv_completed_date ||
        deal.rv_completed_date < from || deal.rv_completed_date > to ||
        deal.rv_completed_date > today || seen.has(deal.id)) continue;
    seen.add(deal.id);
    if (deal.representation === 'selling') result.buyer++;
    else if (deal.representation === 'listing') result.seller++;
    else result.unknown++;
  }
  result.total = result.buyer + result.seller;
  return result;
}
export function matchesTransactionReference(deal, query) {
  const search = query.trim().toLowerCase();
  if (!search || deal.address.toLowerCase().includes(search)) return true;
  if (deal.transaction_number == null) return false;
  const raw = String(deal.transaction_number);
  const padded = raw.padStart(6, '0');
  const prefix = deal.kind === 'Listing' ? 'lst' : 'sle';
  return raw === search || padded === search ||
    (prefix + '-' + padded).includes(search) || ('tx-' + padded).includes(search);
}
