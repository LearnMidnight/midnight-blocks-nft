# Midnight Blocks

Every Midnight Blocks tee is printed from one Midnight block. Its buyer gets a free collectible of the tee's record card: a token on Midnight that exists once, for that block only.

## How it works

- **One token type per block.** Each block's collectible is an unshielded Midnight token with a type of its own: `tokenType(domainOf(block), contract)`. No other contract can make a token of that type.
- **Exactly one of each.** The contract mints a block once, as exactly 1, and refuses to mint the same block again.
- **It goes straight to the buyer's wallet.** It is minted to the buyer's unshielded address (`mn_addr…`). Their wallet holds it like any other unshielded token, and they can send it on. The chain shows who holds it.
- **Only the shop's minter can mint.** The minter proves it knows the admin secret. The contract stores only a SHA-256 commitment to that secret, set at deploy. The admin can also correct a minted block's card URL and hand the role to a new secret. Nothing else can change: there is no burning and no taking a token back.
- **Read from the public state, no circuit needed:** the name ("Midnight Blocks"), the symbol ("MBLK"), each block's token type (`minted`), its card URL (`tokenURIs`), and the count.

### Why unshielded

A shielded token minted by a contract can't be found by the recipient's wallet, which would need the coin's details delivered separately (OpenZeppelin notes this in its `NativeShieldedTokenFamily`). An unshielded token sent to an address shows up in that wallet like NIGHT does.

Owners also can't safely be coin public keys checked with `ownPublicKey()`, because that is only a claim the caller makes. Here the chain's own unshielded transfers decide who holds a token, so the contract never needs to check an owner.

## The contract

`src/midnight-blocks.compact`, for Compact 0.36.1 (ledger 9). Three circuits go on chain:
- `mint(block, to, uri)`
- `setTokenURI(block, uri)`
- `setAdmin(newCommitment)`

## Check it

```bash
npm ci
bash check/run.sh            # compiles with `compact compile +0.36.1`, then runs the in-memory check
```

The check covers:
- minting puts exactly 1 of the block's own token type at the recipient's address;
- the same block can't be minted twice;
- someone without the admin secret can't mint, correct a URL or take the minter role;
- handing the role on works;
- the URLs and token types read back.

CI (`.github/workflows/check.yml`) runs the same check on every pull request.

## Licence

MIT
