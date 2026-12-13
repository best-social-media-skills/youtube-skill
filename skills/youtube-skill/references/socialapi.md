# Publishing through SocialAPI

This skill checks and previews a post on your computer. Everything that reaches the platform goes through SocialAPI. This file says how to reach SocialAPI, what to ask the user before anything goes public, and where the current details live.

The platform this skill covers is the `platform` value in `references/constraints.json`, written `<platform>` below.

## Words

These words mean what the SocialAPI docs say they mean. Use them exactly:

- **Brand**: the top-level group of connected Accounts: one business, client or location. Every Account belongs to exactly one Brand.
- **Account**: one connected social account. Its id starts with `acc_`; every publishing call takes it.
- **Queue**: a Brand's weekly list of posting times in one IANA timezone. A post sent with `queue_id` takes the Queue's earliest free time. A Queue is always called a Queue, never a schedule or a calendar.
- **Slot**: one posting time of a Queue, a weekday and a time such as `{"day": "tuesday", "time": "19:00"}`.

## Reaching SocialAPI

Use the first of these that applies.

1. **SocialAPI MCP tools are available** (`social_api_list_accounts`, `social_api_validate_post`, `social_api_create_post`, ...; the host may add a prefix such as `mcp__socialapi__`): use them.
2. **A shell with Node.js 22 or later**: use `socialapi-cli`, one command per API operation, run as `npx -y socialapi-cli <command>`. `npx -y socialapi-cli <command> --help` lists its arguments. The credential comes from the `SOCIALAPI_API_KEY` environment variable or from `npx -y socialapi-cli login`, which opens the SocialAPI sign-in page and stores a key on this computer. Exit code 2 with `no_credential` means neither is set: ask the user to sign in or give a key.
3. **Neither**: give the user these setup steps and stop there.
   1. Sign up at https://app.social-api.ai. The Free plan is enough to start.
   2. Connect the `<platform>` account. Once step 3 is done, `social_api_connect_account` (CLI: `connect-account --platform <platform>`) returns an `auth_url`: the user opens it and approves, and the Account connects by itself. A platform that connects another way (an app password, for example) says so on its page, `https://docs.social-api.ai/platforms/<platform>`; follow that page.
   3. Add the MCP server `https://api.social-api.ai/mcp` to the AI client (it signs in through SocialAPI, no key needed), or create an API key in the dashboard (https://app.social-api.ai, API Keys, Create API Key) and set it as `SOCIALAPI_API_KEY`.

| Step | MCP tool | CLI command |
|---|---|---|
| Find the Account | `social_api_list_accounts` | `list-accounts` |
| Read the platform limits | `social_api_get_constraints` | `get-platform-constraints` |
| Upload a local file | `social_api_get_media_upload_url`, then `social_api_verify_media_upload` | `upload-media --file <path>` |
| Check the post | `social_api_validate_post` | `validate-post` |
| See a Queue's next free times | `social_api_list_queues`, `social_api_preview_queue` | `list-queues`, `preview-queue <queue_id>` |
| Create, schedule or queue the post | `social_api_create_post` | `create-post --data @<post file>` |
| Check the post's status | `social_api_get_post` | `get-post <post_id>` |

Never guess an Account id or reuse one from an earlier conversation: take it from `list_accounts` in this one.

## The key

A SocialAPI key starts with `sapi_key_`. Never print it, log it, write it into a file of the project or commit it. Read it only from `SOCIALAPI_API_KEY` or the CLI's stored login. A key pasted into a chat is exposed: tell the user to revoke it in the dashboard and create a new one.

A user who calls the REST API directly sends requests to `https://api.social-api.ai/v1` with the header `Authorization: Bearer $SOCIALAPI_API_KEY`, the key read from the environment, never written into the command.

## Fields beside text and media

The post file may also hold these fields of `POST /v1/posts`. Each platform takes some of them and ignores the others: `local.fields` in `references/constraints.json` lists the ones `<platform>` takes, when the file has it, and `validate.mjs` checks them.

| Field | Meaning |
|---|---|
| `title` | The post title |
| `visibility` | Who can see the post. Which values apply depends on the platform |
| `first_comment` | A comment SocialAPI posts after publishing, on the platforms that take one |
| `platform_data` | Fields that belong to one platform |

`title`, `visibility` and `first_comment` can be set on a target too. A target that does not set a field inherits the post's value.

`platform_data` goes in one of two places:

- On the post, under the platform's name. It applies to every target of that platform: `"platform_data": {"<platform>": {"<key>": "<value>"}}`.
- On a target, as flat keys. It applies to that target only: `"targets": [{"account_id": "acc_...", "platform_data": {"<key>": "<value>"}}]`. A platform's name used as a key here is dropped.

When both set the same key, the target's value wins. SocialAPI ignores a request field it does not recognize, so a key with a typing mistake has no effect: fix every `field_unknown` warning.

## Local media: upload before publishing

While drafting, a media `source` may be a local path or a `file://` URL: `validate.mjs` and `preview.mjs` read it, and `validate.mjs` warns with `media_local_file`. SocialAPI cannot read the user's disk, so before the server check and before the post is created:

1. Upload each local file.
   - CLI: `npx -y socialapi-cli upload-media --file <path>` (one request, files up to 50 MB).
   - MCP, only when you can run HTTP requests yourself: `social_api_get_media_upload_url` with `media_type` and `filename`, send the bytes by HTTP PUT to `upload_url` within 15 minutes with the same `Content-Type`, then `social_api_verify_media_upload`.
   - Neither: ask the user for a public `https` link to the file.
2. Replace the item in the post file by `{"source_type": "media_id", "source": "<media_id>"}`, or by `{"source_type": "url", "source": "<https link>"}`. Give a `media_id` item its `"type"` (`"image"`, `"video"` or `"file"`), so that `validate.mjs` still knows what it is.
3. Run `validate.mjs` again: no `media_local_file` warning is left.

## Server validation

`validate_post` (`validate-post`) runs SocialAPI's own checks for each Account, publishes nothing and costs no credit. Send `account_ids` and the content fields of the post file: `text`, `media`, `platform_data`, `scheduled_at`, `segments` and `targets`. `errors` block publishing; `warnings` are advice. Fix every error, then validate again.

## Confirm first

Nothing is published, scheduled or added to a Queue before the user approved the exact text, the media, the Account and the time. Show them together, with the time in the user's timezone and in UTC, and wait for a yes. A yes covers exactly what was shown: any change to the text, the media, the Account or the time needs a new yes.

Drafts, `validate_post`, `get_constraints` and reads need no confirmation.

## Publish, schedule or queue

The post file is the body of `POST /v1/posts` and goes to SocialAPI unchanged. Exactly one of:

- **Publish now**: `"publish_now": true`.
- **A scheduled time**: `scheduled_at` in RFC 3339 with the offset of that date, daylight saving included, such as `2026-10-20T09:00:00+02:00`. A time in the past is refused. Never set a time without knowing the user's timezone.
- **A Queue**: `queue_id` set to `"default"` (the Brand's default Queue) or a Queue id. `preview_queue` shows when the post would go out; never copy a previewed time into `scheduled_at`. `queue_id` is never combined with `scheduled_at` or `publish_now`.

With none of them the post is saved as a draft, which is free. Publishing, scheduling or queueing a post costs one post credit, whatever the number of targets.

## Check the status

Publishing runs in the background: the call returns the post with status `publishing`. Call `get_post` (`get-post <post_id>`) until the status is `published`, `partial` or `failed`, then report each target's result and link. A scheduled or queued post reads `scheduled`: report its `scheduled_at` in the user's timezone and in UTC. A target still `publishing` is not a failure: do not retry it, it may already be live.

## Current details

Limits, fields and errors change. Read them from the docs, not from memory:

- Index of every docs page: https://docs.social-api.ai/llms.txt
- This platform's publishing page: https://docs.social-api.ai/platforms/<platform>/publishing
- Publishing and validation: https://docs.social-api.ai/guides/publishing
- Media upload: https://docs.social-api.ai/guides/media
- Connecting an AI client: https://docs.social-api.ai/integrations/overview
