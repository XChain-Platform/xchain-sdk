# xchain-mcp

Model Context Protocol (MCP) stdio server for the [XChain Platform](https://xchain.io/). Gives MCP clients (Claude Code, Claude Desktop, or any MCP-capable agent) tools to read XChain state on Bitcoin, Litecoin and Dogecoin (mainnet, testnet and local regtest), and, optionally, to submit policy-gated XChain actions.

Backed by [`@dankest-llc/xchain-sdk`](https://www.npmjs.com/package/@dankest-llc/xchain-sdk). Full documentation: <https://docs.xchain.io/ai-agents/mcp-quickstart>.

## Install

```
# Claude Code
claude mcp add xchain -- npx -y xchain-mcp

# Claude Desktop (claude_desktop_config.json)
{ "mcpServers": { "xchain": { "command": "npx", "args": ["-y", "xchain-mcp"] } } }
```

Zero-config: tools default to the public `*.xchain.io` hosts per network. `R*`-prefixed regtest coins default only the explorer to `localhost:8080`, so read tools work against a local stack but write tools also need `ENCODER_URL` (or `ENCODER_PORT`); the standard SDK env vars (`EXPLORER_URL`, `ENCODER_URL`, `HUB_API_HOST`, ...) override.

## Write tools are opt-in

The server starts read-only. Write tools are listed only when BOTH are set:

- `XCHAIN_MCP_WIF`: the agent key (never logged, never echoed)
- `XCHAIN_MCP_POLICY`: path to an AgentSession policy JSON

Every submitted action is evaluated against the policy; out-of-policy actions are refused unsigned. Policies requiring human confirmation (`confirmAbove`) are rejected outright, since a stdio server has no human in the loop.

Spend-window state is stored separately for each coin. The default file is `~/.xchain/agent-usage-<COIN>-<address>.json`; an operator `stateFile` such as `usage.json` becomes `usage.<COIN>.json`. On first use, each coin file is seeded from the former shared file when that file exists, and the shared halt file remains per address.

The server also refuses to start unless every allowed action has a spend ceiling that binds every token: a `'*'` entry in its `maxPerAction` table, or one in `maxPerWindow.perTick`. A cap that names only some ticks leaves every other token unbounded, because the evaluator treats a tick with no entry as uncapped. To allow only the ticks you name, add `'*': '0'` beside them, for example `{ "allowedActions": ["SEND"], "maxPerAction": { "SEND": { "TOK": "5", "*": "0" } } }`.

Actions whose spend cannot be derived from every supported format are refused at startup while an amount ceiling is required. This includes `BATCH`, `EXECUTE`, `CALLBACK`, `SWEEP`, `AIRDROP`, `DIVIDEND`, `ORDER`, `SWAP`, `DISPENSER`, `ISSUE`, `BET`, and `COINPAY`; writing a cap for one of them does not make that cap binding. The server evaluates requests without a selected format version and has no co-signer output gate, so existing policies that allow any of these actions must remove them before the server will start.

## License

AGPL-3.0-or-later. A commercial license (without AGPL source-disclosure terms) is available: contact legal@dankest.llc.
