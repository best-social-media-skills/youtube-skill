# YouTube skill

An Agent Skill that helps your AI agent write the title, description and tags of a YouTube video, check the post against YouTube's limits on your computer, show you a preview, and publish, schedule or queue it through SocialAPI once you say yes.

Not affiliated with, endorsed by, or sponsored by Google LLC. YouTube is a trademark of Google LLC.

## What it does

| Capability | A request you might type |
| --- | --- |
| Write a title, a description and tags for a video | "Write the YouTube post for rye-launch.mp4, the first night of our new rye sourdough." |
| Check a post on your computer, with no network: the title, the size of the description, the video's type and size, the visibility and YouTube's own fields | "Check post.json for YouTube before I send it." |
| Preview the post with its title, description, visibility and a 16:9 frame | "Show me how this YouTube video will look." |
| Explain why a post is refused and offer a version that fits | "Why won't YouTube take this description? It's only 2,100 Japanese characters." |
| Publish now as public, unlisted or private, after you confirm | "Put this on our channel now, unlisted." |
| Schedule a video for a time in your timezone | "Publish this on YouTube on Friday at 6pm Paris time." |
| Upload today as private and have YouTube make it public later | "Put it on the channel today so I can check it, and make it public on Friday at 6pm." |
| Add a video to your Queue, so it takes the next free Slot | "Add this to our YouTube Queue." |
| Post a first comment under a public or unlisted video | "Add a first comment asking which loaf they want next." |
| Save a draft | "Save this as a draft, I'll finish it later." |
| Check whether a video went out, and repair one that failed | "Did yesterday's video publish?" |

The first four work without a SocialAPI account. The others need one: see [What needs a SocialAPI account](#what-needs-a-socialapi-account).

A post is one video for one channel. No setting makes a Short: on a standard channel, YouTube files a square or vertical video of up to three minutes as one. The skill does not answer comments or read statistics.

## Requirements

- An AI agent that reads Agent Skills (`SKILL.md` files). The agents with install steps below all do.
- Node.js 22 or later, to run the two local scripts. Check with `node --version`.
- Optional: a SocialAPI account and a YouTube channel, to upload media, publish, schedule or queue. The Free plan is enough to start. A Google login without a channel cannot be connected.

## Install

The skill lives in this repository, `best-social-media-skills/youtube-skill`. Each release on the [releases page](https://github.com/best-social-media-skills/youtube-skill/releases) also has a zip, `youtube-skill-<version>.zip`, that holds the skill folder.

The Claude Code, Codex, Gemini CLI, Antigravity, Cursor and Copilot CLI plugins also add the SocialAPI MCP server, `https://api.social-api.ai/mcp`. The `skills` CLI, the zip and a manual copy add the skill only: follow [Connect SocialAPI](#connect-socialapi) to give it a way to publish.

### Any agent, with the `skills` CLI

```sh
npx skills add best-social-media-skills/youtube-skill
```

It asks which agents to install for. Pass `-a claude-code`, `-a codex`, `-a cursor` (and so on) to choose them yourself, and `-g` to install for your user instead of the current project. `npx skills add best-social-media-skills/youtube-skill --list` shows what it would install.

### Claude Code

In a Claude Code session:

```text
/plugin marketplace add best-social-media-skills/youtube-skill
/plugin install youtube-skill@youtube-skill
```

From a terminal, the same two steps:

```sh
claude plugin marketplace add best-social-media-skills/youtube-skill
claude plugin install youtube-skill@youtube-skill
```

### Codex

```sh
codex plugin marketplace add best-social-media-skills/youtube-skill
```

Then start `codex`, type `/plugins`, pick `youtube-skill` and install it.

### Gemini CLI

```sh
gemini extensions install https://github.com/best-social-media-skills/youtube-skill
```

### Antigravity

```sh
agy plugin install https://github.com/best-social-media-skills/youtube-skill
```

### Cursor

```sh
git clone https://github.com/best-social-media-skills/youtube-skill ~/.cursor/plugins/local/youtube-skill
```

Then run **Developer: Reload Window** from the Command Palette. To install the skill alone, use `npx skills add best-social-media-skills/youtube-skill -a cursor`.

### GitHub Copilot

Copilot CLI:

```sh
copilot plugin install best-social-media-skills/youtube-skill
```

With the GitHub CLI, for Copilot or another agent:

```sh
gh skill install best-social-media-skills/youtube-skill youtube-skill
```

VS Code finds the skill in any of the folders listed under [Copy it by hand](#copy-it-by-hand).

### Claude.ai

1. Turn on code execution: **Settings**, then **Capabilities**. On a Team or Enterprise plan an owner may need to allow skills first.
2. Download `youtube-skill-<version>.zip` from the [releases page](https://github.com/best-social-media-skills/youtube-skill/releases). Do not unzip it.
3. Open **Plugins** ([claude.ai/plugins](https://claude.ai/plugins)), choose **Add**, then **Upload plugin**, and pick the zip. If your account shows **Customize**, then **Skills** instead, choose **+**, then **Upload a skill**.

Claude.ai runs the scripts in its own sandbox. It cannot reach files on your computer, so attach the video to the conversation.

### Copy it by hand

Copy the folder `skills/youtube-skill` into a skills folder your agent reads:

| Folder | Read by |
| --- | --- |
| `.agents/skills/` in a project | Codex, Gemini CLI, Antigravity, Cursor, GitHub Copilot, VS Code |
| `.claude/skills/` in a project | Claude Code, Cursor, GitHub Copilot, VS Code |
| `~/.agents/skills/` for your user | Codex, Gemini CLI, Cursor, GitHub Copilot, VS Code |
| `~/.claude/skills/` for your user | Claude Code, Cursor, VS Code |

```sh
git clone https://github.com/best-social-media-skills/youtube-skill
mkdir -p .agents/skills
cp -r youtube-skill/skills/youtube-skill .agents/skills/
```

On Windows PowerShell, the last two lines are:

```powershell
New-Item -ItemType Directory -Force .agents\skills
Copy-Item -Recurse youtube-skill\skills\youtube-skill .agents\skills\
```

## Quick start

This first video goes from a draft to your channel. It needs a SocialAPI account with your YouTube channel connected ([Connect SocialAPI](#connect-socialapi)). Steps 1 to 3 work without one.

1. Put the video in your project folder and type:

   > Write the YouTube post for videos/rye-launch.mp4: the first night of our new rye sourdough.

   The agent writes a post file, such as `rye-launch.json`, with the title, the description, the visibility and the video. It asks what it still needs: which channel, who may see the video, when it goes out, and whether it is made for kids. That last answer is the channel owner's legal declaration, so the agent never chooses it for you.

2. The agent runs the local check and tells you the result. A title over 100 characters, a description over 5,000 bytes or a file that is not a video is reported, and the agent fixes it and checks again.

3. The agent writes `rye-launch.preview.html` beside the post file and gives you its path. Open it in a browser: you see the title, the description, the visibility, the video in a 16:9 frame, and the size of the description next to its limit.

4. When the preview looks right, type:

   > Looks good. Publish it now, public.

   The agent uploads the video to SocialAPI, puts the returned media id in the post file, checks it again, and runs SocialAPI's own validation. Nothing is on YouTube yet.

5. The agent shows you the exact title, description, visibility, made-for-kids answer, video, channel and "now", and waits. Type:

   > Yes.

   Any change after this point, even one word of the title, brings the same question back.

6. The agent publishes the post, then reads its status until it is `published` or `failed`. You get the status and the link to the video.

To schedule instead, ask "Publish it on Friday at 6pm Paris time": at step 5 you see the time in your timezone and in UTC, and SocialAPI uploads the video at that time. To have the video on the channel before then, ask for it to be uploaded now as private and made public on Friday. To use your Queue, ask "Add it to our Queue".

## What needs a SocialAPI account

| Without an account | With a SocialAPI account |
| --- | --- |
| Writing and editing the title, description and tags | Uploading a local video |
| Checking the post on your computer (`validate.mjs`) | SocialAPI's own validation of the post |
| The preview (`preview.mjs`) | Publishing now, scheduling, or adding to a Queue |
| Advice on YouTube's limits and fields | Checking whether a video went out, with its link |

On the Free plan, as the [plans page](https://docs.social-api.ai/guides/plans) gives it:

| Allowance | Free plan |
| --- | --- |
| Brands | 2 |
| Posts per billing period (on the Free plan, a month that starts on the day your SocialAPI account was created) | 10 |
| Interactions (replies and DMs) per billing period | 50 |
| Media storage | 100 MB |

Publishing, scheduling or queueing a post uses one post credit, whatever the number of accounts it goes to. A retry of a failed post uses one more. A draft and SocialAPI's validation use none. A video larger than your media storage cannot be uploaded: give the agent a public `https` link to it, or choose a larger plan. Paid plans have no post limit. Check current prices and allowances on the [plans page](https://docs.social-api.ai/guides/plans).

## Connect SocialAPI

1. Sign up at [app.social-api.ai](https://app.social-api.ai). The Free plan needs no payment.
2. Connect your YouTube channel in the dashboard. Or, once step 3 is done, ask your agent to "connect my YouTube channel to SocialAPI": it gives you a link, you sign in with Google and approve, and the channel connects.
3. Give your agent a way to reach SocialAPI, in one of two ways:
   - The MCP server. The plugins above add it for you. Otherwise add `https://api.social-api.ai/mcp` (Streamable HTTP) to your agent. In Claude Code:

     ```sh
     claude mcp add socialapi --transport http https://api.social-api.ai/mcp
     ```

     The first time a tool runs, your agent opens a SocialAPI sign-in page. You need no API key. Steps for each agent are in the [MCP server docs](https://docs.social-api.ai/integrations/overview).
   - `socialapi-cli`, when your agent has a shell and Node.js. Sign in once:

     ```sh
     npx -y socialapi-cli login
     ```

     Or create an API key in the dashboard (**API Keys**, then **Create API Key**) and set it as `SOCIALAPI_API_KEY` in your environment:

     ```sh
     export SOCIALAPI_API_KEY="your key"
     ```

     On Windows PowerShell: `setx SOCIALAPI_API_KEY "your key"`, then open a new terminal. The dashboard shows a key once. It starts with `sapi_key_`.

If the MCP server is connected, the agent uses it. Otherwise it uses `socialapi-cli`. With neither, it gives you these steps and stops before anything leaves your computer.

## Limits

The skill checks a post against these limits before anything is sent. They are SocialAPI's limits for YouTube, plus the rules of each field. The description is counted in bytes: an accented letter takes 2 and a Japanese character 3. SocialAPI's validation does not check the length of the title, so a title over 100 characters is caught here or refused by YouTube. For the rest, limits change, so when this table and SocialAPI's validation disagree, SocialAPI's validation decides.

<!-- limits:start -->

| Limit | Value |
| --- | --- |
| Longest text | 5,000 |
| Text length counted in | bytes |
| Most hashtags | No limit |
| Most mentions | No limit |
| Video types | `video/mp4`, `video/quicktime`, `video/x-msvideo`, `video/webm` |
| Largest video | 262,144 MiB (274,877,906,944 bytes) |
| Carousels | No |
| Fewest carousel items | 0 |
| Most carousel items | 0 |
| Videos in a carousel | No |
| Carousel takes images only | No |
| Carousel takes photos only | No |
| Scheduled posts | Yes |
| Scheduling mode | `native` |
| Other media beside a `platform_attachment_id` | No |
| Media already on the platform (platform_attachment_id) | No |
| Crop aspect ratio | 1.778 |
| Format `video` | Any other post. Media: exactly 1 video |
| Field `text` | Required |
| Field `title` | Type string, at most 100 characters. When `platform_data.title` is not set: required |
| Field `visibility` | One of `public`, `unlisted`, `private` |
| Field `first_comment` | Type string |
| Field `platform_data.title` | Type string, at most 100 characters |
| Field `platform_data.category_id` | Type string |
| Field `platform_data.tags` | Type string or array |
| Field `platform_data.default_language` | Type string |
| Field `platform_data.made_for_kids` | Type boolean |
| Field `platform_data.embeddable` | Type boolean |
| Field `platform_data.license` | Type string, one of `youtube`, `creativeCommon` |
| Field `platform_data.public_stats_viewable` | Type boolean |
| Field `platform_data.publish_at` | Type string, only when `visibility` is `private` or not set |
| Field `platform_data.recording_date` | Type string |
| Field `platform_data.contains_synthetic_media` | Type boolean |
| Field `platform_data.notify_subscribers` | Type boolean |
| Field `platform_data.playlist_id` | Type string |
| Field `platform_data.cover_url` | Type string |

From SocialAPI's `GET /v1/posts/validate`, read on 2026-12-13.

<!-- limits:end -->

## Commands

The agent runs these for you. You can run them yourself from the repository folder; replace `skills/youtube-skill` with the folder you installed. Both work offline and from any working directory.

### `validate.mjs`

```sh
node skills/youtube-skill/scripts/validate.mjs <post.json> [--constraints <file>]
```

Checks a post file against `references/constraints.json`, or against the file given with `--constraints`. Try it on an example:

```sh
node skills/youtube-skill/scripts/validate.mjs examples/posts/invalid/text_too_long.json
```

It prints one JSON document:

```json
{
  "ok": false,
  "platform": "youtube",
  "issues": [
    {
      "code": "text_too_long",
      "severity": "error",
      "field": "text",
      "message": "Text is 5400 bytes, over the limit of 5000.",
      "limit": 5000,
      "actual": 5400
    }
  ]
}
```

The check covers the description, the video, the time, `title`, `visibility`, `first_comment` and `platform_data`. YouTube's own fields may sit on the post under `platform_data.youtube`, or flat in a target's `platform_data`, whose value wins. It does not look for `<` or `>`, which YouTube refuses in a title or a description, for more than 500 characters of tags, or for a `publish_at` in the past.

Each issue has a `code`, a `severity` (`error` or `warning`), the `field` it concerns, a `message`, and `limit` and `actual` when a number applies. Warnings never block a post.

| Exit code | Meaning |
| --- | --- |
| 0 | No error. There may be warnings. |
| 1 | At least one error. |
| 2 | Wrong usage, or a file that cannot be read or is not JSON. The message is on stderr. |

### `preview.mjs`

```sh
node skills/youtube-skill/scripts/preview.mjs <post.json> [--out <file.html>] [--constraints <file>]
```

Writes one self-contained HTML file: the title, the description, the visibility, the video in a 16:9 frame, the size of the description against its limit, and every issue `validate.mjs` finds. The page has its own plain design. Without `--out`, the file goes beside the post file as `<name>.preview.html`. It prints:

```json
{
  "ok": true,
  "file": "/tmp/posts/rye-launch.preview.html"
}
```

`file` is the absolute path. `ok` is `false` when the post has an error. The exit codes are the same as `validate.mjs`.

## Examples

`examples/posts/` holds post files in the shape SocialAPI takes. Before you send one, replace `acc_YOUR_ACCOUNT_ID` with your account id and `YOUR_MEDIA_ID` with the id of your uploaded video.

| File | What it shows |
| --- | --- |
| [valid/public-now.json](examples/posts/valid/public-now.json) | A public video published now, with chapters, hashtags, a category and tags |
| [valid/unlisted.json](examples/posts/valid/unlisted.json) | An unlisted video that does not notify subscribers, its YouTube fields on the target |
| [valid/private-publish-at.json](examples/posts/valid/private-publish-at.json) | A video uploaded now as private, which YouTube makes public at `publish_at` |
| [valid/scheduled-first-comment.json](examples/posts/valid/scheduled-first-comment.json) | A public video scheduled with `scheduled_at` and its UTC offset, with a first comment |
| [valid/queue.json](examples/posts/valid/queue.json) | A video added to the default Queue with `queue_id` |
| [valid/draft.json](examples/posts/valid/draft.json) | A draft, with no target and no time |

Each file in `examples/posts/invalid/` breaks one rule, and its name is the `code` that `validate.mjs` reports: `text_required`, `text_too_long`, `media_not_found`, `media_type_unsupported`, `platform_attachment_id_not_supported`, `carousel_not_supported`, `media_count`, `media_kind`, `field_required`, `field_type`, `field_value_not_allowed`, `field_too_long`, `field_not_allowed`, `queue_conflict`, `scheduled_at_invalid` and `scheduled_at_past`.

## Safety and privacy

- Nothing is published, scheduled or added to a Queue before you approve the exact title, description, visibility, video, channel and time. A change after your yes needs a new yes. Drafts and checks need none.
- What leaves your computer at each step:
  - Writing, `validate.mjs` and `preview.mjs`: nothing. The scripts make no network request. When you open the preview, your browser loads the video if the post links to it by `https` URL.
  - Uploading media: the local video goes to SocialAPI.
  - SocialAPI's validation: the post's description, media reference, YouTube fields and account id go to SocialAPI. Nothing is published.
  - Publishing, scheduling or queueing: SocialAPI sends the post to YouTube at the time you approved. With `publish_at`, the video goes to YouTube at once and stays private until that time.
  - Checking the status: the post id goes to SocialAPI.
- Your agent sees the files and requests you give it, as with any other task.
- The MCP server signs you in through SocialAPI and needs no key. With `socialapi-cli`, keep the key in `SOCIALAPI_API_KEY` or the CLI's login. Do not put it in a post file, a project file or a commit. The agent never prints or stores a key. If you paste a key into a chat, revoke it in the dashboard and create a new one.
- SocialAPI's privacy policy: [social-api.ai/privacy](https://social-api.ai/privacy).

## Troubleshooting

| What you see | What to do |
| --- | --- |
| `node: command not found`, or a syntax error from a script | Install Node.js 22 or later and open a new terminal. |
| Exit code 2 and `cannot read post file` | The path is wrong, or the file is not JSON. A relative path is read from your working directory. |
| Warning `media_local_file` | Normal while drafting. The file must be uploaded before publishing: the agent does it, or asks you for a public `https` link. |
| Error `text_too_long` | Shorten the description. `limit` and `actual` give its size in bytes. |
| Error `field_required` or `field_too_long` on `title` | Every video needs a title of at most 100 characters. |
| Error `field_not_allowed` on `publish_at` | Set `visibility` to `private`, or use `scheduled_at` instead. |
| Error `media_type_unsupported` | Use an MP4, MOV, AVI or WebM video. |
| Error `media_count`, `media_kind` or `carousel_not_supported` | A YouTube post takes exactly one video and no image. |
| Any other error that starts with `field_` | The message names the field and what it may hold. The [limits table](#limits) lists every field. |
| Warning `field_unknown` | SocialAPI does not send that field. Correct its name. A video whose visibility is set under a wrong name goes out public. |
| Error `scheduled_at_invalid` or `scheduled_at_past` | Give a future time with its UTC offset, such as `2030-04-02T09:00:00+02:00`. |
| Error `queue_conflict` | Choose one of publish now, a scheduled time, or the Queue. |
| `socialapi-cli` exits with code 2 and `no_credential` | Run `npx -y socialapi-cli login`, or set `SOCIALAPI_API_KEY`. |
| MCP tool calls fail with HTTP 401 | Remove the SocialAPI server from your agent and add it again to sign in again. |
| `429 validation.post_limit_exhausted` | Your plan's posts for this billing period are used up. They all come back when the next period starts. `period_end` in `GET /v1/usage` gives that time, or ask the agent for your usage. |
| `413 billing.storage_quota` | The video does not fit your plan's media storage. Use a public `https` link, delete old files or change plan. |
| `429 publishing.velocity_limit` | The channel reached 25 posts in an hour or 50 in 24 hours, or your SocialAPI account used its daily upload allowance. Wait for the time in `Retry-After`. |
| `platform.youtube.no_channels` while connecting | The Google login has no YouTube channel. Create one, then connect again. |
| The post stays `publishing` | Wait and ask for the status again. Do not post it a second time: it may already be live. |
| The post reads `failed` | The reason is in the post's target error. Ask the agent what failed: it corrects the same post and retries it after your yes. |
| The video is up, but its thumbnail, first comment or playlist is missing | SocialAPI reports no error for these three. Ask the agent to set the thumbnail again, which gives the reason when YouTube refuses it. Custom thumbnails need a verified channel, and a private video takes no comments. |
| The agent ignores the skill | Name YouTube in your request. Check that the skill folder is in a folder your agent reads, then start a new session. |

Errors from SocialAPI are listed in the [errors reference](https://docs.social-api.ai/guides/errors).

## Compatibility

- The skill uses the Agent Skills format: one `SKILL.md` with its scripts and references. The agents in [Install](#install) read it.
- The scripts use Node.js built-ins only, with no package to install. Their tests run on Ubuntu and Windows with Node.js 22 on every change. macOS is not in that test run.
- The plugin manifests pass Claude Code's `claude plugin validate --strict`, and the `skills` CLI lists the skill.
- Claude.ai runs the scripts in its own sandbox. It reads attached files only.

## Update and uninstall

| Installed with | Update | Uninstall |
| --- | --- | --- |
| `skills` CLI | `npx skills update youtube-skill` | `npx skills remove youtube-skill` |
| Claude Code | `claude plugin update youtube-skill@youtube-skill` | `claude plugin uninstall youtube-skill@youtube-skill`, then `claude plugin marketplace remove youtube-skill` |
| Codex | `codex plugin marketplace upgrade youtube-skill` | Uninstall it in `/plugins`, then `codex plugin marketplace remove youtube-skill` |
| Gemini CLI | `gemini extensions update youtube-skill` | `gemini extensions uninstall youtube-skill` |
| Antigravity | Uninstall, then install again | `agy plugin uninstall youtube-skill` |
| Cursor | `git -C ~/.cursor/plugins/local/youtube-skill pull`, then reload the window | Delete `~/.cursor/plugins/local/youtube-skill` and reload the window |
| Copilot CLI | `copilot plugin update youtube-skill` | `copilot plugin uninstall youtube-skill` |
| GitHub CLI | `gh skill update youtube-skill` | Delete the skill folder it installed |
| Claude.ai | Upload the new zip | Remove it from **Plugins** (or **Skills**) |
| A copy by hand | Copy the new folder over the old one | Delete the folder |

What changed in each version is in [CHANGELOG.md](CHANGELOG.md).

## Support

- A problem with the skill or its scripts: open an issue on [GitHub](https://github.com/best-social-media-skills/youtube-skill/issues). Include the command, its output and your Node.js version, and never a key.
- A problem with your SocialAPI account, billing or publishing: [social-api.ai/contact](https://social-api.ai/contact). SocialAPI's documentation is at [docs.social-api.ai](https://docs.social-api.ai), and its status at [status.social-api.ai](https://status.social-api.ai).

## License

[MIT](LICENSE), copyright SocialAPI.
