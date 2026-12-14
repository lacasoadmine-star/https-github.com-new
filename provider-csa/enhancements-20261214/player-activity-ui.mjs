// The existing History screen shows money movements. Game rounds remain in
// the game and operations history; only posted cashback credits show here.
export function SWWalletHistory(rows) {
  const payment = new Set([
    'agent_transfer', 'agent_withdrawal', 'agent_cash_withdrawal',
    'telebirr_deposit', 'cbebirr_deposit', 'deposit', 'withdrawal',
    'withdrawal_refund', 'withdrawal_reversal', 'cashback', 'daily_cashback',
    'cashback_bonus', 'cashback_credit', 'cashback_payout'
  ]);
  return (Array.isArray(rows) ? rows : []).filter(row => payment.has(row?.kind));
}

export function SWPaymentActivity({fallback = []}) {
  const [ledger, setLedger] = h.useState(null);
  const [delayed, setDelayed] = h.useState(false);
  h.useEffect(() => {
    const request = new AbortController();
    fetch('/api/csa/activity?scope=wallet', {
      cache: 'no-store', credentials: 'same-origin', signal: request.signal
    }).then(async response => {
      if (!response.ok) throw Error('Wallet activity unavailable');
      const result = await response.json();
      if (result.currency !== 'ETB' || !Array.isArray(result.ledger)) throw Error('Wallet activity unavailable');
      if (!request.signal.aborted) setLedger(result.ledger);
    }).catch(() => {
      if (!request.signal.aborted) setDelayed(true);
    });
    return () => request.abort();
  }, []);
  return a.jsxs(a.Fragment, {
    children: [
      delayed && a.jsx('small', {role:'status', children:'Showing available payment records.'}),
      a.jsx(my, {rows:SWWalletHistory(ledger ?? fallback)})
    ]
  });
}

export function patchPlayerActivity(source) {
  const marker = '/*superwin-wallet-history-payments-v2*/';
  if (source.includes(marker)) return source;
  const wallet = 'a.jsx(my,{rows:Nt.ledger})';
  const game = ',a.jsxs("section",{className:"player-panel",children:[a.jsx("h2",{children:"Game History"}),a.jsx(um,{rows:Nt.rounds})]})';
  const offer = /!be&&!_&&a\.jsxs\("div",\{className:"cashback",children:\[a\.jsx\("span",\{children:"⚑"\}\),"ETB · (?:superwinn\.net|Superwin)"\]\}\),/;
  if (source.split(wallet).length !== 2 || source.split(game).length !== 2) {
    throw Error('PLAYER_WALLET_HISTORY_SOURCE_DRIFT');
  }
  return source.replace(wallet, 'a.jsx(SWPaymentActivity,{fallback:Nt.ledger},o.id)')
    .replace(game, '')
    .replace(offer, '')
    .replace('a.jsx(SWPlayerActivity,{}),', '') +
    '\n' + [SWWalletHistory,SWPaymentActivity].map(fn=>fn.toString()).join('\n') + '\n' + marker;
}
