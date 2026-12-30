# Contributing to Phraselet

You can help by reporting a bug, describing a task that’s difficult to complete, improving the docs or submitting a fix. Please follow the [code of conduct](CODE_OF_CONDUCT.md).

## Report a problem or suggest a change

[Search existing issues](https://github.com/mpbagwel/phraselet/issues) or [open a new one](https://github.com/mpbagwel/phraselet/issues/new/choose). For larger changes, describe the use case first so we can discuss the approach.

Issues and pull requests are public. Use made-up phrases and remove private URLs, notes and credentials from screenshots and logs. [Report security issues privately](SECURITY.md).

## Test a change

1. Fork the repository, clone your fork and create a branch from the latest `main`.
2. Use Node.js 22.12 or later. From the repository root, run the same checks as [GitHub Actions](.github/workflows/ci.yml).

   ```sh
   npm run check
   npm ci --prefix mcp --ignore-scripts
   npm test --prefix mcp
   ```

3. For extension changes, [load the extension from source](README.md#load-from-source-for-development) in a separate Chrome profile. Test the affected workflow with sample cards. For popup changes, check keyboard navigation and layout in the actual popup.
4. For MCP changes, try the [sample export](mcp/README.md#try-the-sample). Keep personal backups outside the repository.

## Open a pull request

Keep the change focused. Explain the problem, link any related issue and describe what you tested. Include a regression test for a bug fix when practical.

Call out changes to permissions, stored data or anything sent off the device. Check that existing cards and JSON backups still work. Keep the base, on-device Nano and internal OpenAI builds separate. See the [release checklist](RELEASE.md) for build-specific checks.
