import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectUnsigned, rebalancePreview } from '../server.mjs';

const wallet = 'CLZgo6SRhJ571k63KusvvU9ZGx6ze1JqZPz3FVE9WyQH';
const unsignedTx = () => { const b = new Uint8Array(1 + 64 + 40); b[0] = 1; b[65] = 0x80; return b; };

test('inspectUnsigned reports empty signature slots and the message version', () => {
  const b = unsignedTx();
  assert.deepEqual(inspectUnsigned(b), { signatureSlots: 1, unsigned: true, version: 'v0', bytes: b.length });
  b[5] = 7;
  assert.equal(inspectUnsigned(b).unsigned, false);
});

test('rebalancePreview builds via Jupiter, simulates without signing, and refuses signed transactions', async () => {
  const seen = [];
  const make = tx => async (url, init = {}) => {
    seen.push([String(url), init.method || 'GET', init.body ? JSON.parse(init.body) : null]);
    if (String(url).includes('/quote')) return Response.json({ inAmount: '1000000000', outAmount: '57000000', otherAmountThreshold: '56715000', slippageBps: 50, priceImpactPct: '0.0001', routePlan: [{ swapInfo: { label: 'Whirlpool' } }] });
    if (String(url).includes('/swap')) return Response.json({ swapTransaction: Buffer.from(tx).toString('base64'), lastValidBlockHeight: 1 });
    return Response.json({ jsonrpc: '2.0', id: 1, result: { context: { slot: 9 }, value: { err: null, unitsConsumed: 120000, logs: ['Program JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4 invoke [1]', 'Program JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4 success'] } } });
  };
  const out = await rebalancePreview({ wallet, from: 'SOL', amount: '1' }, { env: {}, fetcher: make(unsignedTx()) });
  assert.equal(out.transaction.unsigned, true);
  assert.equal(out.simulation.ok, true);
  assert.deepEqual(out.simulation.programs, ['JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4']);
  assert.equal(out.quote.outAmount, 57);
  const sim = seen.find(([, , body]) => body?.method === 'simulateTransaction');
  assert.equal(sim[2].params[1].sigVerify, false);
  assert.ok(!seen.some(([, , body]) => body?.method === 'sendTransaction'));
  const signed = unsignedTx(); signed[3] = 1;
  await assert.rejects(rebalancePreview({ wallet, from: 'SOL', amount: '1' }, { env: {}, fetcher: make(signed) }), /not an unsigned transaction/);
  await assert.rejects(rebalancePreview({ wallet: 'nope', from: 'SOL', amount: '1' }, { env: {}, fetcher: make(unsignedTx()) }), /valid Solana wallet/);
});
