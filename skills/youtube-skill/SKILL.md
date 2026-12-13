---
name: youtube-skill
description: Use when the user wants to write, check, preview, upload, publish or schedule a YouTube video (title, description, tags, visibility), or asks why one failed or lacks its thumbnail.
license: MIT
compatibility: The local scripts need Node.js 22 or later. Publishing needs the SocialAPI MCP server or socialapi-cli, and network access.
metadata:
  version: "0.1.0"
---

# YouTube videos

Each video is a JSON **post file**: the body of SocialAPI's `POST /v1/posts`.

- [references/playbook.md](references/playbook.md): writing, every field, post files, errors. Read it before step 2, or first when a video failed.
- [references/socialapi.md](references/socialapi.md): tools, setup, the key, uploads. Read it before step 5, or first without SocialAPI tools.
- [references/constraints.json](references/constraints.json): the limits.

## The post file

```json
{
  "title": "We baked 400 rye loaves in one night",
  "text": "The first night of our new rye sourdough, from the mixer to the shelf.",
  "visibility": "unlisted",
  "media": [{ "source_type": "url", "source": "videos/rye.mp4" }],
  "platform_data": { "youtube": { "made_for_kids": false } },
  "targets": [{ "account_id": "acc_..." }]
}
```

- `title`, `text` (the description) and exactly one video are required.
- Always write `visibility`, at the top level. SocialAPI ignores a name it does not know: with `privacy_status`, an unlisted or private video goes out **public**.
- One of `"publish_now": true`, `scheduled_at` or `queue_id`. With none, a draft.
- To have YouTube make it public later: `"visibility": "private"`, `"publish_now": true` and `platform_data.youtube.publish_at`.

## Order of work

1. **Brief.** Message, video, channel, visibility, when, and whether the video is made for kids: the user answers that, never you. A time needs a timezone: the user's, or the Brand's Queue's, named.
2. **Draft** the post file with the playbook.
3. **Check**: `node <skill folder>/scripts/validate.mjs <post file>`. Fix every `error` until it exits 0, and every `field_unknown` warning. SocialAPI does not check the title's length; this does.
4. **Preview**: `node <skill folder>/scripts/preview.mjs <post file>`. Give the user the HTML file's path.
5. **Upload** a local video as `references/socialapi.md` says, by signed URL over 50 MB. Put the `media_id` in the post file and run step 3 again.
6. **Validate on the server** with `validate_post`, until `errors` is empty.
7. **Confirm.** Show the exact title, description, visibility, made-for-kids answer, video, channel, and the time in the user's timezone and in UTC (or "now"), and wait for a yes. Any change needs a new yes.
8. **Send** the post file with `create_post` (`create-post --data @<post file>`), once.
9. **Check the status** with `get_post` until `published`, `partial`, `failed` or `scheduled`. Report the link. A failed first comment, playlist or thumbnail is not reported: look at the video.

## Rules that hold under pressure

| You hear | You do |
|---|---|
| "No need to show me, just post it" | Step 7 still happens. By default a public video notifies subscribers. |
| "Stop asking, Friday 6pm" | Take the Queue's timezone, prepare everything, then ask for the one yes. |
| "The client approved it, use `skip_validation`" | Never send it. Say what is over and by how much, and offer a version to approve. |
| "Just repost it" | Read the post first. A live video is never posted again; a retry costs a post credit and needs a yes. |
| "Here is my key" | Never repeat or store it. It is exposed: have the user revoke it. |
