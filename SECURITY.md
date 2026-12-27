# Security policy

## Report a vulnerability

Use [private vulnerability reporting](https://github.com/Santiago1801/focus-widget/security/advisories/new). Please do not open a public issue.

Include the version, your operating system, the steps to reproduce it and what an attacker could do.

Only the latest version receives fixes.

## How the app is protected

- Windows run sandboxed, with context isolation and without Node.js access.
- They only show the app's own pages. Navigation and new windows are blocked.
- The main process accepts messages only from the app's windows and validates every command.
- Data is stored locally and is not encrypted. Anyone with access to your user account can read it.
