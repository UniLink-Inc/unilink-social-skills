---
name: setup
description: Connect this agent to UniLink so posts can be scheduled, check that the connection works, or explain free mode when this client cannot sign in. Use when the user says "setup unilink social skills", "set me up", "install unilink skills", or pastes the unilink-social-skills repo URL. Not for writing or scheduling posts; those are post-writer and schedule.
---

# Setup

Connect the user's agent to their UniLink account through the UniLink MCP server, then prove the connection with one read-only check. Writing posts needs no account; only scheduling and publishing go through UniLink.

Answer in the user's language. Translate the quoted lines below into it.

## Rules for the whole skill

- **Show, then ask, then run.** Show every command or file change in full before it happens, and run it only after the user says yes. A yes covers only the step it was asked for.
- **OAuth only.** The user signs in to UniLink in their browser. Never ask for a password, token, API key or code, and say so if the user offers one: "UniLink sign-in happens in your browser. Don't paste passwords or keys here."
- **Steps the user must do** (slash commands, settings screens, the browser sign-in): give them as a short numbered list and wait until the user says they are done.

## Steps

### 1. Name the client

Say which client you are running in (Claude Code, claude.ai or Claude Desktop, ChatGPT, Cursor, Codex, Gemini CLI, Grok, or something else). If you cannot tell, ask the user. Done when the client is named.

If the UniLink tools (`get_account_info` from a server named `unilink`) are already available to you, skip to step 3.

### 2. Connect, per client

The MCP server URL is `https://unilink.us/mcp` for every client.

**Claude Code**

1. If this skill came from the installed `unilink` plugin, the server already exists as `plugin:unilink:unilink`. Go to item 3.
2. Otherwise offer the plugin, which brings the skills and the server together. Show and, after a yes, run:
   ```
   claude plugin marketplace add UniLink-Inc/unilink-social-skills
   claude plugin install unilink@unilink
   ```
   If the user would rather not install a plugin, offer the server alone:
   ```
   claude mcp add --transport http unilink https://unilink.us/mcp
   ```
   If the output says Claude Code must restart or reload, tell the user to do that and say "set me up" again.
3. The user signs in: run `/mcp`, pick `unilink` (or `plugin:unilink:unilink`), choose Authenticate, sign in to UniLink in the browser and click Allow. While they do it, say: "Signing in to UniLink in your browser…"

**claude.ai or Claude Desktop**

The user does all of it in the app:

1. Settings → Connectors → Add custom connector.
2. Paste `https://unilink.us/mcp` and add it.
3. Sign in to UniLink and click Allow.
4. For the skills: download the skill zips from the Releases page of `https://github.com/UniLink-Inc/unilink-social-skills` and upload each one in Settings → Skills.

**ChatGPT**

ChatGPT gets the connector only; it has no skill loader. The user:

1. Turns on developer mode, then adds a custom connector.
2. Uses the URL `https://unilink.us/mcp`.
3. Signs in to UniLink and clicks Allow.

**Cursor**

1. If this skill came from the installed UniLink Cursor plugin, the server already exists. Go to item 3.
2. Otherwise the server goes into `~/.cursor/mcp.json`. Read the file first. Show the change, then write it after a yes: add a `unilink` entry under `mcpServers` and keep every server already there. In an empty or missing file the whole content is:
   ```json
   {"mcpServers":{"unilink":{"url":"https://unilink.us/mcp"}}}
   ```
   The user can add it in Cursor Settings → MCP → Add new MCP server instead.
3. The user clicks Connect (Needs login) next to `unilink`, signs in to UniLink and clicks Allow.

**Codex, Gemini CLI, Grok, or any other client**

This client cannot sign in to UniLink yet. Explain free mode and stop:

> "Everything except scheduling works here: brand brief, hooks, grading, writing and repurposing posts. When you ask me to schedule, I'll save the posts to `posts-ready.md` (or give you a copy-ready block) so you can post them yourself or schedule them in UniLink."

Then end with the closing line from step 4. Do not run step 3.

Done when the user says the sign-in finished, or the client is in free mode.

### 3. Check the connection

1. Call `get_account_info`. It lists the account's profiles as `[ID: n] @username`.
   - The call fails or asks for authentication: the sign-in did not finish. Repeat the sign-in item for this client once, then check again. If it fails a second time, quote the error and stop.
   - No profiles: the account has no UniLink page yet. Give the link `https://unilink.us/signup?s=agent-github-skills`, explain free mode as above, and stop.
   - One profile: use it.
   - Several profiles: list them and ask which one the user posts from.
2. Call `smm_list_connected_accounts` with that `profileId`.
   - Every platform shows `NOT connected`: say that social accounts are connected in the UniLink Dashboard, give the link `https://unilink.us/social-planner/integrations`, and stop. Writing still works.
   - Otherwise report: "Connected as @username, accounts: …", naming each connected platform and account, and the one marked `[posts go here]` where a platform has several.

Done when both calls returned and the result is reported to the user, or a stop above was reached.

### 4. Close

End with exactly one line: "Ask me for a post whenever you're ready."

## UniLink tools used

- get_account_info
- smm_list_connected_accounts
