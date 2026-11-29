# Change Log


## 1.1.0

### Changed
- Inline blame now uses standard editor theme colors (`editorLineNumber.foreground`,
  `editorWarning.foreground`, `disabledForeground`) — automatically adapts to any theme,
  including High Contrast.
- All `svn` calls now use `execFile`/`execFileSync` with explicit UTF-8 encoding —
  fixes broken non-ASCII author names and commit messages, and removes shell-injection
  risk with paths containing quotes.
- Blame computation is now asynchronous — no more blocking the extension host on large files.

### Fixed
- Multi-root workspaces: switching between two files with the same relative path could
  fail to refresh blame.
- Cancel-storm: files where `svn blame` failed were retried on every cursor move,
  hammering the extension host. Failures are now cached per file.
- Debounced refresh on document change could skip saving a different file.
- `${author}`/`${date}`/`${revision}` tokens used more than once in format string
  were not all replaced.
- Stub "Last empty line is missing from blame" was always added, even when not needed.
- Possible `TypeError` on `blameLines[nline]` when the array was shorter than the cursor line.
- High Contrast and High Contrast Light themes rendered inline blame with the wrong colors.
- Binary files are now silently skipped instead of logging a blame error on every move.

### Removed
- Color setting `svnlens.blameForegroundColor` — replaced by the standard editor theme
  colors listed above. If you customized it and want the old look back, customize
  `editorLineNumber.foreground` via `workbench.colorCustomizations`.

### Added
- Warning on startup if `svn` is not found in `PATH`.


## 1.0.4

- Fix additional issue #1: Information about the last opened tracked file was displayed in a file that is not tracked.


## 1.0.3

- Fixed a bug issue #1: It's displaying in the github copilot chat code.
- Added log out channel "SVN Lens"


## 1.0.2

- Fixed a bug for unversioned lines. The code for this was lost in an update.
- Fixed an empty last line bug. svn blame doesn't show it. Added a stub "Last empty line is missing from blame"


## 1.0.1

- Improved stability
- Added additional commit information to Hover


## 0.0.4

- Initial release
- Working in Windows
- Now works in multifolder wokspace
- Fixed problem for username with dot symbols
- If the file is modified and not saved, decarators are deleted