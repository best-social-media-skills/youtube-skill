# YouTube playbook

What a YouTube post takes, how to write it, one post file for each case, and what to do when something fails. The limits are the ones in `constraints.json`; when they differ from this page, that file wins.

Contents: [What a post takes](#what-a-post-takes), [Title](#title), [Description](#description), [Tags](#tags), [Visibility](#visibility), [When it goes out](#when-it-goes-out), [Post files](#post-files), [Fields](#fields), [First comment, playlist and thumbnail](#first-comment-playlist-and-thumbnail), [Shorts](#shorts), [Errors](#errors), [Rules the check does not know](#rules-the-check-does-not-know).

## What a post takes

- Exactly one video: MP4, MOV, AVI or WebM, up to 256 GB. No image, no second item, no post without a video.
- A title and a description. Both are required.
- A video over 15 minutes needs a verified YouTube account.
- The channel must exist: a Google login without a YouTube channel cannot be connected (`platform.youtube.no_channels`).

## Title

Up to 100 characters, without `<` or `>`.

- Say what the video shows. When the title promises something else, viewers may stop watching.
- Put the most important words near the beginning: viewers may see only part of the title. The series name or episode number goes at the end.
- Keep ALL CAPS and emoji rare.

| Instead of | Write |
|---|---|
| `Episode 12 - Mill & Stone Bakery - rye` | `We baked 400 rye loaves in one night (ep. 12)` |
| `YOU WON'T BELIEVE THIS BREAD!!!` | `Rye sourdough from start to finish, in one night` |

SocialAPI does not check the title's length. Without `validate.mjs`, a title that is too long fails on YouTube, after the upload.

## Description

`text` is the description: up to 5,000 **bytes**, without `<` or `>`. An accented letter takes 2 bytes, a Japanese character 3, an emoji 4 or more, so a text of 2,100 Japanese characters is already over.

Write it in this order:

1. **The first lines say what the video is.** Viewers see only these before "Show more". Use the one or two main words of the title again.
2. **Chapters**, when the video has parts. One line for each: a timestamp, then a name. The first is `00:00`, there are at least three, in order, and each chapter lasts at least 10 seconds. Some channels must first get access to YouTube's advanced features.
3. **Links and credits.** A link is clickable once the channel has access to YouTube's advanced features.
4. **About the channel**, then up to three hashtags. YouTube shows up to three of them by the title, and ignores all of them when a video has more than 60.

```text
The first night of our new rye sourdough: 400 loaves, two ovens and one broken mixer.

00:00 Mixing the dough
02:15 Shaping by hand
05:40 Into the oven
08:05 Opening the doors

Baked by Ana and Tom at Mill & Stone.

#sourdough #rye #bakery
```

Give each video its own description. Do not list tags in it: YouTube's spam policy forbids that.

## Tags

`platform_data.youtube.tags`, as an array (`["rye bread", "sourdough"]`) or a comma-separated string.

- Tags play a minimal role in how people find a video. The title, the thumbnail and the description matter more. Use a few that are true, and the common misspellings of the subject.
- 500 characters for all of them together. The separator between two tags counts, and a tag with a space counts 2 more.
- Tags are not hashtags: those go in the description.

When someone asks for a pile of tags "so it ranks", write a few that fit and say why.

## Visibility

| Value | Who can watch | Where it shows |
|---|---|---|
| `public` | Anyone | Search, the channel, the subscribers' feed |
| `unlisted` | Anyone with the link | Not on the channel's Videos tab, and not in search unless someone adds it to a public playlist |
| `private` | The owner and the people they choose | Nowhere, and nobody can comment |

Without `visibility` the video is public. Write the value each time, at the top level of the post file or on a target.

With the CLI, send the file with `create-post --data @<post file>`: the flag `--visibility` refuses `unlisted`.

## When it goes out

| The user wants | Post file | What happens |
|---|---|---|
| Now | `publish_now: true` | The video is uploaded with its visibility |
| At a time, of any visibility | `scheduled_at` | SocialAPI uploads the video at that time. Until then nothing is on YouTube |
| In the usual posting times | `queue_id` | SocialAPI gives the post the next free Slot |
| On the channel today, public later | `visibility: "private"`, `platform_data.youtube.publish_at`, `publish_now: true` | The video is uploaded at once as private, and YouTube makes it public at that time |

- `publish_at` can only make a video **public**. For an unlisted or private video at a set time, use `scheduled_at`.
- Use one of `scheduled_at` and `publish_at`, never both.
- Both take a time with its offset, such as `2030-04-02T09:00:00+02:00`.
- Check that `publish_at` is in the future: YouTube publishes the video immediately when it is in the past, and the local check does not look at it.
- During the penalty period of a Community Guidelines strike YouTube does not publish a scheduled video. It has to be scheduled again.

## Post files

Replace the account id and the media id. The same files are in `examples/posts/valid/` of this skill's repository.

Public now:

```json
{
  "title": "We baked 400 rye loaves in one night",
  "text": "The first night of our new rye sourdough: 400 loaves, two ovens and one broken mixer.",
  "visibility": "public",
  "publish_now": true,
  "media": [{ "source_type": "media_id", "source": "YOUR_MEDIA_ID", "type": "video" }],
  "platform_data": {
    "youtube": { "category_id": "22", "tags": ["rye bread", "sourdough", "bakery"], "made_for_kids": false }
  },
  "targets": [{ "account_id": "acc_YOUR_ACCOUNT_ID" }]
}
```

Unlisted, for the people who get the link, with the YouTube fields on the target:

```json
{
  "title": "Spring collection, a first cut for review",
  "text": "A first cut of the spring collection film. Please do not share the link yet.",
  "visibility": "unlisted",
  "publish_now": true,
  "media": [{ "source_type": "media_id", "source": "YOUR_MEDIA_ID", "type": "video" }],
  "targets": [
    { "account_id": "acc_YOUR_ACCOUNT_ID", "platform_data": { "made_for_kids": false, "notify_subscribers": false } }
  ]
}
```

Private now, made public by YouTube at `publish_at`:

```json
{
  "title": "Our spring collection, a full tour",
  "text": "Every piece of the spring collection, shown on the rail and worn.",
  "visibility": "private",
  "publish_now": true,
  "media": [{ "source_type": "media_id", "source": "YOUR_MEDIA_ID", "type": "video" }],
  "platform_data": {
    "youtube": { "publish_at": "2030-04-02T09:00:00+02:00", "made_for_kids": false }
  },
  "targets": [{ "account_id": "acc_YOUR_ACCOUNT_ID" }]
}
```

## Fields

`title`, `text`, `visibility` and `first_comment` go at the top level or on a target. The others go under `platform_data.youtube` on the post, or flat in a target's `platform_data`, whose value wins. A key that is not in this table is not sent to YouTube.

| Field | What it holds |
|---|---|
| `title` | The title, up to 100 characters. Required |
| `text` | The description, up to 5,000 bytes. Required |
| `visibility` | `public` (default), `unlisted` or `private` |
| `first_comment` | A comment posted on the video right after the upload |
| `platform_data.title` | Used only when the top-level `title` is empty. Leave it out |
| `platform_data.category_id` | A category id as a string, such as `"22"` for People & Blogs. [YouTube's category list](https://developers.google.com/youtube/v3/docs/videoCategories/list) gives the others |
| `platform_data.tags` | An array, or a comma-separated string |
| `platform_data.default_language` | The language of the title and description: `en`, `fr` |
| `platform_data.made_for_kids` | `true` or `false` (default). See below |
| `platform_data.contains_synthetic_media` | `true` when the video has AI-generated or altered content that seems real. YouTube requires the disclosure. Default `false` |
| `platform_data.publish_at` | When YouTube makes the video public. Only with `private` |
| `platform_data.notify_subscribers` | Default `true` |
| `platform_data.playlist_id` | A playlist of the channel to add the video to |
| `platform_data.cover_url` | The public `http` or `https` address of a JPG or PNG thumbnail, up to 50 MB. Verified channels only |
| `platform_data.recording_date` | `YYYY-MM-DD` |
| `platform_data.license` | `youtube` (standard) or `creativeCommon` |
| `platform_data.embeddable` | Whether other sites can embed the video |
| `platform_data.public_stats_viewable` | Whether the view and like counts are public |

**Made for kids** is the channel owner's legal declaration, and a wrong one can have legal consequences. Ask the user, or read it back to them in the confirmation. The default says the video is not made for kids.

## First comment, playlist and thumbnail

SocialAPI adds these three after the upload. When one fails, the post still reads `published` and carries no error, so look at the video itself.

- **`first_comment`** goes out right after the upload, and nobody can comment on a private video. With `visibility` `private`, `publish_at` included, leave it out and have the comment written once the video is public. Or use `scheduled_at` with `public`, which posts the video and its comment at that time.
- **`cover_url`** needs a verified channel. Best at 3840x2160 (16:9), at least 640 pixels wide.
- **To set a thumbnail again** on a published video, which also tells why YouTube refuses it: `npx -y socialapi-cli update-youtube-video <account_id> <platform_post_id> --cover-url <address>`, or `PATCH /v1/platforms/youtube/accounts/{account_id}/videos/{video_id}`. The same call edits the title, the description, the visibility and the tags. It changes a live video: show the change and wait for a yes.

## Shorts

No field makes a Short. On a standard channel, YouTube categorizes a square or vertical video of up to three minutes as one. A wider video, such as 16:9, is not.

For a video that will be a Short, tell the user before they approve:

- links in its description are not clickable;
- its thumbnail applies only once YouTube has processed the Short. Leave `cover_url` out, and set it afterwards as above.

`preview.mjs` shows every video in a 16:9 frame, YouTube's standard on a computer, and does not show the thumbnail, the first comment or `publish_at`. Say those in the confirmation.

## Errors

Before sending, `validate.mjs` reports:

| Code | Do this |
|---|---|
| `field_required` | Write the top-level `title` |
| `field_too_long` | Cut the title to 100 characters |
| `text_required`, `text_too_long` | Write the description, or cut it to 5,000 bytes |
| `media_count`, `media_kind`, `carousel_not_supported` | Keep one video and nothing else |
| `media_type_unsupported` | Convert the file to MP4, MOV, AVI or WebM |
| `platform_attachment_id_not_supported` | Upload the file, or give a public link |
| `field_not_allowed` on `publish_at` | Set `visibility` to `private`, or use `scheduled_at` |
| `field_value_not_allowed`, `field_type` | The message names the values or the type the field takes |
| `field_unknown` (warning) | Correct the name: SocialAPI does not send it |

From SocialAPI, on the request or in a failed target's `error`:

| Code | Meaning | Do this |
|---|---|---|
| `publishing.validation_failed` | The request was refused, nothing was sent | Fix each item of `error.meta.issues` |
| `validation.field_required` | No title on the target | Add `title` |
| `validation.video_url`, `validation.video_size` | SocialAPI could not fetch the video at its link, or read its size | Upload the file and use its `media_id` |
| `platform.youtube.api_error` | YouTube refused the video. `message` carries its reason: a title over 100 characters, an unknown category, tags over the limit, a channel over its upload limit | Fix that reason, then retry |
| `platform.youtube.rate_limit` | YouTube's own limit | Wait, then retry |
| `platform.youtube.auth`, `platform.youtube.insufficientPermissions` | The connection or its permission is gone | The user reconnects the channel, then retry |
| `platform.youtube.account_suspended` | YouTube suspended or closed the channel | The owner settles it with YouTube. Reconnecting does not help |
| `publishing.velocity_limit` (429) | More than 25 posts in an hour or 50 in 24 hours for the channel, or the daily upload allowance | Wait for `Retry-After`. Nothing was created. A scheduled post waits and goes out later |
| `validation.post_limit_exhausted` (429) | The plan's posts for this billing period are used | Wait for the next period, or change plan |
| `billing.storage_quota` (413) | The upload does not fit the plan's media storage (100 MB on the Free plan) | Use a public link, delete old files, or change plan |
| `resource.conflict` (409) | The same title and text went out on this channel in the last 24 hours | Check that it is not the same video before anything else |

To repair a `failed` post: read it with `get_post`, fix the cause with `update_post` (`update-post <post_id>`), show the result, get a yes, then `retry_post` (`retry-post <post_id>`). A retry costs one post credit. Never create the post again beside the failed one, and never retry a target that is still `publishing`.

## Rules the check does not know

`validate.mjs` cannot see these, so look at them yourself before the confirmation: `<` or `>` in the title or the description, more than 500 characters of tags, a `publish_at` in the past, a `cover_url` that is not a public `http` or `https` address.
