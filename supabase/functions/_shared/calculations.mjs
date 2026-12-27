// Standard taxable BC brokerage commissions and fees. Agent-registration rules remain separate.
export const BC_GST_RATE = 5;
const cents=v=>{const n=Number(v);if(!Number.isFinite(n)||n<0||n>9999999999999)throw new Error('Invalid commission or deposit amount');return Math.round((n+Number.EPSILON)*100)};
export function commissionBreakdown(listingValue,sellingValue,gstRate=BC_GST_RATE){
 const listing=cents(listingValue),selling=cents(sellingValue);
 const rate=Number(gstRate);if(!Number.isFinite(rate)||rate<0||rate>100)throw new Error('Invalid GST rate');
 const listingGST=Math.round(listing*rate/100),sellingGST=Math.round(selling*rate/100);
 const commission=listing+selling,gst=listingGST+sellingGST,total=commission+gst;
 return {listing,selling,listingGST,sellingGST,commission,gst,total};
}
export function isBrokerageFee(category,description=''){
 return category==='Office fee'||/(deal|transaction)[ _-]*fee/i.test(category+' '+description);
}
export function brokerageFeeGST(amount){return Math.round(cents(amount)*BC_GST_RATE/100)}
export function calculateClosing(d){
 const {listing,selling,listingGST,sellingGST,commission,gst,total}=commissionBreakdown(d.listing_commission,d.selling_commission,Number(d.gst_rate)),deposit=cents(d.deposit_amount);
 const held=d.deposit_holder==='our_brokerage'?deposit:0;
 const ownCommission=d.representation==='listing'?listing+listingGST:selling+sellingGST;
 if(d.deposit_holder==='other_brokerage'&&!d.deposit_brokerage?.trim())throw new Error('Enter the brokerage holding the deposit');
 return {listing,selling,listingGST,sellingGST,commission,gst,total,deposit,held,deducted:Math.min(held,ownCommission),remittance:Math.max(0,held-ownCommission),shortfall:Math.max(0,ownCommission-held),ownCommission,external:d.deposit_holder==='other_brokerage'};
}
export const money=cents=>new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD'}).format(cents/100);
export function packetTexts(d,brokerage,side,extra=''){
 const lawyer=d[side+'_lawyer'];if(!lawyer?.email)throw new Error('Select the '+side+' lawyer before preparing documents');
 if(!d.completion_date||!d.buyer_name?.trim()||!d.seller_name?.trim())throw new Error('Complete buyer/seller legal names and completion date');
 if(d.kind!=='Sale')throw new Error('Closing documents require a sale');
 const c=calculateClosing(d);
 const otherSide=side==='seller'?'buyer':'seller';
 const other=d[otherSide+'_lawyer'];
 const otherContact=['',
  (otherSide==='buyer'?"Buyer's":"Seller's")+' legal representative:',
  'Name: '+(other?.name?.trim()||'Not recorded'),
  'Law firm: '+(other?.firm?.trim()||'Not recorded'),
  'Address: '+(other?.address?.trim()||'Not recorded'),
  'Email: '+(other?.email?.trim()||'Not recorded'),
  'Phone: '+(other?.phone?.trim()||'Not recorded'),
  ''
 ].join('\n');
 const header=[brokerage.name,brokerage.address,[brokerage.email,brokerage.phone].filter(Boolean).join(' | ')].filter(Boolean).join('\n');
 const common=`${header}\n\nProperty: ${d.address}\nMLS: ${d.mls_number||'Not entered'}\nBuyer(s): ${d.buyer_name}\nSeller(s): ${d.seller_name}\nSale price: ${money(Math.round(Number(d.sale_price||0)*100))}\nCompletion: ${d.completion_date}\nFile reference: ${d.id}\n\nTo: ${lawyer.name}\n${lawyer.firm}\n${lawyer.address}\nEmail: ${lawyer.email}\n`;
 const summary=`\nListing commission (before GST): ${money(c.listing)}\nSelling commission (before GST): ${money(c.selling)}\nCommission subtotal: ${money(c.commission)}\nGST (${d.gst_rate}%): ${money(c.gst)}\nTotal commission including GST: ${money(c.total)}\nOur brokerage commission including GST: ${money(c.ownCommission)}\n\nDeposit recorded: ${money(c.deposit)}\nDeposit holder: ${c.external?d.deposit_brokerage:brokerage.name}\nDeposit held by our brokerage: ${money(c.held)}\n${c.external?'Proposed our-side commission to retain from deposit:':'Proposed our-side commission to retain in brokerage Trust pending legal completion:'} ${money(c.deducted)}\nProposed remaining deposit balance (confirm all authorized disbursements): ${money(c.remittance)}\nOur commission still to be received: ${money(c.shortfall)}\n`;
 const external=c.external?'\nThe deposit is held by the other brokerage named above. It is not held by us and is not included in funds available for remittance by our brokerage. Coordinate commission payment and any deposit release with that holder.':'\nThe figures above are proposed completion instructions, not proof of release. Before remitting excess deposit, obtain written directions from both parties or their conveyancers and the receiving conveyancer’s stakeholder undertaking. Confirm any separate brokerage entitlements. Retain our commission in Trust until legal completion and lawful withdrawal.';
 return {cir:'COMMISSION INSTRUCTION REPORT\n\n'+common+summary+external+(brokerage.cir_footer?'\n\n'+brokerage.cir_footer:'')+(extra?'\n\nBack-office instructions:\n'+extra:''),letter:'LETTER TO COMPLETE\n\n'+common+'\nDear '+lawyer.name+',\n\nPlease arrange completion of the transaction identified above on the completion date. The enclosed Commission Instruction Report sets out the brokerage commission, GST, deposit holder and proposed remittance figures.\n'+summary+external+'\n'+otherContact+'\n'+(extra||brokerage.letter_footer||'Please confirm receipt and advise our office of any missing information required to complete.')+'\n\nKind regards,\n'+(brokerage.manager_name?brokerage.manager_name+'\nBrokerage Administration\n':'Brokerage Administration\n')+brokerage.name};
}


