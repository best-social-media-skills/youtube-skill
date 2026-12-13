# Changelog

## 0.1.0

First release.

- `validate.mjs` checks a post file against YouTube's limits on your computer, with no network: the title, the description's size in bytes, the number, type and size of the video, the time, `visibility`, `first_comment` and the `platform_data` fields.
- `preview.mjs` writes an HTML page with the title, the description, the visibility, the video in a 16:9 frame, the description's size against its limit, and every problem `validate.mjs` found.
- The skill takes a video from draft to published. It checks and previews the post, uploads the local file, has SocialAPI validate it and asks you to confirm. Then it publishes, schedules or queues the post and checks its status.
- A playbook on titles, descriptions, chapters, tags, visibility and the two ways to schedule, with what to do on each error.
- `examples/posts/` holds 6 valid post files and 16 invalid ones, each breaking one rule.
- Plugin files for Claude Code, Codex, Gemini CLI, Antigravity, Cursor and GitHub Copilot, which also add the SocialAPI MCP server, and a zip of the skill for Claude.ai.
