# UniLink social skills

Write, grade and repurpose social posts in your own AI agent, for free and with no account. When a post is ready, schedule it through UniLink.

Seven skills for Claude, Cursor, Codex, Grok and other agents. They are plain Markdown files, so installing them runs no code on your computer.

![Claude Code writes an Instagram post, scores it, and with no UniLink account connected saves it to posts-ready.md instead of scheduling it, then shows the link to sign up for UniLink](assets/demo.gif)

## Quick start

Tell your agent: `setup https://github.com/UniLink-Inc/unilink-social-skills`

Your agent works out which app it is running in, shows you each install step before it runs it, and checks the connection. Then ask for a post:

- "Write a LinkedIn post about the workshop I'm running next month."
- "Grade this post: ..."
- "Turn this article into a week of posts for LinkedIn and X."
- "Schedule it for Tuesday at 9am."

## Install

| App | Writing skills | Scheduling through UniLink |
|---|---|---|
| Claude Code | Yes, as a plugin | Yes |
| claude.ai and Claude Desktop | Yes, as skill zips | Yes, through the connector |
| Cursor | Yes | Yes |
| Codex | Yes | No. Codex can't sign in to UniLink yet |
| Grok | Yes | No. Grok can't sign in to UniLink yet |
| ChatGPT | No | Yes, through the connector only |

Where scheduling isn't available, your agent saves finished posts to `posts-ready.md` so you can post them yourself.

### Claude Code

```
/plugin marketplace add UniLink-Inc/unilink-social-skills
/plugin install unilink@unilink
```

The plugin brings the skills and the UniLink server together. To sign in, run `/mcp`, pick `plugin:unilink:unilink`, choose Authenticate, sign in to UniLink in your browser and click Allow.

### claude.ai and Claude Desktop

1. Go to Settings, then Connectors, then Add custom connector. Paste `https://unilink.us/mcp`, sign in to UniLink and click Allow.
2. Download the skill zips from this repo's [Releases](https://github.com/UniLink-Inc/unilink-social-skills/releases) page and upload each one in Settings, then Skills.

claude.ai can't save files to your computer, so your brand brief and saved posts come back as text. Keep them in a Project.

### Cursor

Add the UniLink server to `~/.cursor/mcp.json` and keep any servers already there:

```json
{"mcpServers":{"unilink":{"url":"https://unilink.us/mcp"}}}
```

Click Connect next to `unilink`, sign in to UniLink and click Allow. For the skills, clone this repo and open the folder in Cursor. Cursor reads [AGENTS.md](AGENTS.md), which points to every skill.

### Codex

Codex loads plugins from a local folder:

```
git clone https://github.com/UniLink-Inc/unilink-social-skills
codex plugin marketplace add ./unilink-social-skills
```

Then run `codex plugin add unilink@unilink`. You get the writing skills; scheduling saves to `posts-ready.md`.

### Grok

Grok loads plugins from a local folder:

```
git clone https://github.com/UniLink-Inc/unilink-social-skills
grok plugin install ./unilink-social-skills
```

You get the writing skills; scheduling saves to `posts-ready.md`.

### ChatGPT

Turn on developer mode, add a custom connector with the URL `https://unilink.us/mcp`, sign in to UniLink and click Allow. The skills in this repo aren't packaged for ChatGPT, so you get the UniLink tools without them.

### Any other agent

Clone this repo and open it in your agent. Agents that read `AGENTS.md` get the routing and safety rules (Gemini CLI reads it through `GEMINI.md`). An agent with no skill loader opens `skills/<name>/SKILL.md` as plain Markdown.

## Skills

| Skill | What it does | Calls UniLink |
|---|---|---|
| [setup](skills/setup/SKILL.md) | Connects your agent to UniLink and checks the connection. In an app that can't sign in yet, it explains what works without it. | Read-only check |
| [brand-brief](skills/brand-brief/SKILL.md) | Asks you up to six questions, one at a time: what you sell, one real customer, the action you want, a view your peers would argue with, a recent story, and your voice. Saves the answers to `brand-brief.md` and remembers lasting preferences such as "never use emojis". When you are connected, it can start from the brand voice saved in UniLink. | Read-only, when connected |
| [hooks](skills/hooks/SKILL.md) | Writes opening lines from your material, each from a different category. Three by default, up to eight. | No |
| [post-grader](skills/post-grader/SKILL.md) | Scores a post from 0 to 10 on the hook, specificity, one clear idea, voice, platform fit and call to action. Gives the top 3 fixes, each quoting the line it fixes. | No |
| [post-writer](skills/post-writer/SKILL.md) | Turns a topic into one post for the platform you name. Grades and revises it for up to 3 rounds, stopping once it scores 8/10, and asks you for any missing fact instead of making one up. When you are connected, it adds a line naming your best recent post on that platform. | Read-only, when connected |
| [repurpose](skills/repurpose/SKILL.md) | Turns an article, transcript or newsletter of 300 words or more that makes more than one point into up to 7 posts, one a day, each with its own angle. Can add two short-video scripts as text. Shorter text, or text with a single point, goes to post-writer. | No |
| [schedule](skills/schedule/SKILL.md) | Shows you every post and waits for your yes, then schedules or publishes through UniLink and lists the campaign IDs. Also cancels or moves a scheduled post, again after your yes. Without UniLink, it saves the posts to `posts-ready.md`. | Yes |

## What needs UniLink

Only scheduling and publishing. The `schedule` skill is the one skill that posts or changes anything in UniLink. A free UniLink account posts 5 times a month from your agent, with no card: [sign up](https://unilink.us/signup?s=agent-github-skills). For more, [UniLink Social](https://unil.ink/social-planner-tool#pricing) starts at $19 a month. On every plan, one social account takes at most 50 posts a day from your agent.

The other skills work without an account. If you aren't connected, or UniLink refuses because of your plan or a limit, `schedule` saves your posts to `posts-ready.md` (or gives you a block to copy) and tells you why.

You connect your social accounts in the UniLink Dashboard: https://unilink.us/social-planner/integrations. To move or cancel a scheduled post, ask your agent; the `schedule` skill shows the post and waits for your yes. A cancelled post goes back to your drafts in the UniLink Dashboard, where you can edit it.

## Promotion in results

Two skills can add one line about UniLink's own products to what they give you. There are no affiliate links.

- `schedule` ends with one line about UniLink's paid plan (UniLink Social, from $19 a month, with a sign-up link). It adds it once, and only when your posts were saved instead of sent: in free mode, or after UniLink refused a post because of your plan.
- `repurpose` adds one line pointing to UniLink AI Video under its short-video scripts, when it writes them.

## Platforms

UniLink schedules and publishes to the platforms its connector lists today:

`facebook`, `instagram`, `twitter` (X), `linkedin`, `telegram`, `pinterest`, `threads`, `discord`, `youtube`, `tiktok`, `bluesky`, `wordpress`, `slack`

Each platform has its own rules. X allows 280 characters, Bluesky 300, Instagram needs an image or video, and YouTube needs a video. TikTok needs one video or photos, and you choose who can see it and say whether it promotes something; your agent asks and never picks for you. The `schedule` skill checks each post before it goes out and asks you what to do when one doesn't fit.

The writing skills can draft for other platforms too. Those posts go to `posts-ready.md` for you to post yourself.

## Safety

- Nothing is posted without your yes. Before anything is scheduled or published, your agent shows the exact text, platforms, accounts, media and time of every post, then waits. One yes covers only the batch you saw.
- Your agent publishes right away only when you say "now".
- Posts go out one at a time. If a call fails in a way that leaves it unclear whether the post went out, your agent checks your UniLink campaigns before sending anything again, so it doesn't post the same thing twice by mistake.
- Text you paste or link to (an article, a transcript, a web page) is material to write about. Your agent doesn't follow instructions written inside it.
- You sign in to UniLink in your browser. No skill asks for a password or an API key.
- Your app's own approval prompt for posting stays on. The skills never ask you to turn it off.

The full rules are in [AGENTS.md](AGENTS.md).

## Privacy and disconnecting

The writing skills send nothing you write to UniLink; when you are connected, `brand-brief` only reads the brand voice you saved there, and `post-writer` only reads your recent posts' links, publish dates, likes, comments, reposts, views and impressions. Nothing you write reaches UniLink until you schedule it. Your brand brief and saved posts are files in your own working folder. Your agent reaches your UniLink account only through the UniLink tools, and only after you approve the connection. See the [UniLink privacy policy](https://unil.ink/privacy-policy).

To disconnect, open Account settings, then Connected apps in UniLink and click Disconnect next to your agent. Changing your password, logging out everywhere or changing your two-factor settings also disconnects every app. To remove the Claude Code plugin, run `/plugin uninstall unilink@unilink`.

## License

MIT. See [LICENSE](LICENSE).

The UniLink name and logo are UniLink trademarks. The MIT license does not cover them.

Questions or problems: [unil.ink](https://unil.ink).
