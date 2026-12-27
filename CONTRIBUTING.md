# Contributing

Every bug and idea starts as an issue, and every change reaches `main` through a pull request.

1. Open an [issue](https://github.com/Santiago1801/focus-widget/issues/new/choose), or pick an existing one.
2. Create a branch from `main`, such as `fix/12-missed-alert`.
3. Make the change, with a test when it changes behavior.
4. Run `npm run typecheck`, `npm test` and `npm run test:e2e`. The last one opens the app and does not run on GitHub.
5. Open a pull request that links the issue, for example `Closes #12`. It can be merged when CI passes.

Commits follow [Conventional Commits](https://www.conventionalcommits.org), such as `fix: show the alert on the right screen`.

Report security problems in private, as the [security policy](SECURITY.md) explains.
