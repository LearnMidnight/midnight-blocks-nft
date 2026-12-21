// Midnight Blocks (src/midnight-blocks.compact) in memory, with compact-runtime 0.21 (Compact 0.36.1):
// minting puts exactly 1 of the block's own token type in the recipient's unshielded address; the same
// block can't be minted twice; only the holder of the admin secret can mint, correct a URL or hand the
// role on; the card URLs and token types read back from the public state.
//
// The compiled contract is read from MBLK_BUILD (run.sh sets it; check/out otherwise).
import { webcrypto } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as rt from '@midnight-ntwrk/compact-runtime';

const BUILD = process.env.MBLK_BUILD ?? fileURLToPath(new URL('./out', import.meta.url));
const P = await import(pathToFileURL(join(BUILD, 'contract', 'index.js')).href);

const COIN = '0'.repeat(64);
const hex = (b) => Buffer.from(b).toString('hex');
const bytes = () => webcrypto.getRandomValues(new Uint8Array(32));

let checks = 0;
const ok = (c, what) => { if (!c) throw new Error(`FAILED: ${what}`); checks++; console.log(`ok  ${what}`); };
const fails = async (pr, re, what) => {
  try { await pr; } catch (e) { ok(re.test(String(e?.message ?? e)), `${what} (${String(e?.message ?? e).slice(0, 80)})`); return; }
  ok(false, `${what}: did not fail`);
};

const shop = { secret: bytes() };
const stranger = { secret: bytes() };
const buyer = bytes();
const other = bytes();
const BLOCK = 3962758n;
const URI = 'https://nullifier.io/wp-json/nullifier/v1/nft/mainnet/3962758';

const witnesses = { adminSecret: ({ privateState }) => [privateState, privateState.secret] };
const contract = new P.Contract(witnesses);
const address = rt.sampleContractAddress();

// Every unshielded mint, and every claim that a minted token lands at a user's address.
const mints = [];
const landed = [];
let state = (await contract.initialState(rt.createConstructorContext({}, COIN), 'Midnight Blocks', 'MBLK', P.pureCircuits.adminCommitmentOf(shop.secret))).currentContractState;

const call = async (circuit, args, ps) => {
  const ctx = rt.createCircuitContext({ circuitId: circuit, contractAddress: address, coinPublicKeyOrZswapState: COIN, contractState: state, privateState: ps });
  const out = await contract.impureCircuits[circuit](ctx, ...args);
  const fx = out.context.callProofDataTrace[0].finalQueryContext.effects;
  for (const [domain, amount] of fx.unshieldedMints) mints.push({ domain, amount });
  for (const [[token, to], amount] of fx.claimedUnshieldedSpends) {
    landed.push({ token: token.raw ?? token, to: to.tag === 'user' ? (typeof to.address === 'string' ? to.address : hex(to.address)) : 'contract', amount });
  }
  state.data = out.context.queryContexts[address].state;
  return out.result;
};
const L = () => P.ledger(state.data);
const user = (b) => ({ bytes: b });
const colorOf = (block) => rt.rawTokenType(hex(P.pureCircuits.domainOf(block)), address);

try {
  // ---- the deployment
  ok(L().name === 'Midnight Blocks' && L().symbol === 'MBLK', 'name "Midnight Blocks", symbol "MBLK"');
  ok(hex(L().admin) === hex(P.pureCircuits.adminCommitmentOf(shop.secret)), 'the admin is the commitment to the shop\'s secret, not the secret');
  ok(L().mintedCount === 0n && L().minted.size() === 0n, 'nothing minted yet');

  // ---- minting
  const color = await call('mint', [BLOCK, user(buyer), URI], shop);
  ok(hex(color) === colorOf(BLOCK), `block ${BLOCK}'s token type is tokenType(domainOf(block), this contract)`);
  ok(mints.length === 1 && mints[0].domain === hex(P.pureCircuits.domainOf(BLOCK)) && mints[0].amount === 1n, 'exactly 1 is minted, with the block\'s domain');
  ok(landed.length === 1 && landed[0].token === colorOf(BLOCK) && landed[0].to === hex(buyer) && landed[0].amount === 1n,
    'the 1 goes to the buyer\'s unshielded address');
  ok(L().minted.member(BLOCK) && hex(L().minted.lookup(BLOCK)) === hex(color), 'the public state shows the block minted, with its token type');
  ok(L().tokenURIs.lookup(BLOCK) === URI, 'and its card URL');
  ok(L().mintedCount === 1n, 'one minted');

  // ---- once per block
  await fails(call('mint', [BLOCK, user(other), URI], shop), /minted already/, 'the same block can\'t be minted twice, to anyone');
  ok(mints.length === 1 && L().mintedCount === 1n, 'and nothing more was minted');

  // ---- only the minter
  await fails(call('mint', [BLOCK + 1n, user(other), URI], stranger), /only the minter/, 'someone without the admin secret can\'t mint');
  ok(!L().minted.member(BLOCK + 1n), 'so that block is still unminted');

  // ---- another block: its own token type
  const c2 = await call('mint', [BLOCK + 1n, user(other), 'https://example.test/2'], shop);
  ok(hex(c2) === colorOf(BLOCK + 1n) && hex(c2) !== hex(color), 'another block gets a token type of its own');
  ok(L().mintedCount === 2n && landed.at(-1).to === hex(other), 'minted to its own recipient; two in all');

  // ---- correcting a URL
  await call('setTokenURI', [BLOCK, 'https://nullifier.io/nft/3962758'], shop);
  ok(L().tokenURIs.lookup(BLOCK) === 'https://nullifier.io/nft/3962758', 'the minter can correct a minted block\'s URL');
  await fails(call('setTokenURI', [BLOCK, 'https://evil.test'], stranger), /only the minter/, 'nobody else can');
  await fails(call('setTokenURI', [BLOCK + 5n, URI], shop), /not been minted/, 'and only for a block that has been minted');

  // ---- handing the role on
  const next = { secret: bytes() };
  await fails(call('setAdmin', [P.pureCircuits.adminCommitmentOf(stranger.secret)], stranger), /only the minter/, 'nobody else can take the minter role');
  await call('setAdmin', [P.pureCircuits.adminCommitmentOf(next.secret)], shop);
  await fails(call('mint', [BLOCK + 2n, user(buyer), URI], shop), /only the minter/, 'after handing the role on, the old secret can\'t mint');
  await call('mint', [BLOCK + 2n, user(buyer), URI], next);
  ok(L().mintedCount === 3n && hex(L().minted.lookup(BLOCK + 2n)) === colorOf(BLOCK + 2n), 'the new secret can');

  // ---- the circuits on chain
  const ops = Object.keys(contract.impureCircuits).sort();
  ok(JSON.stringify(ops) === JSON.stringify(['mint', 'setAdmin', 'setTokenURI']), `exactly three circuits go on chain: ${ops.join(', ')}`);

  console.log(`\n${checks} checks passed`);
} catch (e) {
  console.error(`\n${e?.message ?? e}\nafter ${checks} checks`);
  process.exit(1);
}
