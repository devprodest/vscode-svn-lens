[![](https://vsmarketplacebadges.dev/version-short/ZaikinDenis.vscode-svnlens.png)](https://marketplace.visualstudio.com/items?itemName=ZaikinDenis.vscode-svnlens)
[![](https://vsmarketplacebadges.dev/installs/ZaikinDenis.vscode-svnlens.png)](https://marketplace.visualstudio.com/items?itemName=ZaikinDenis.vscode-svnlens)
[![](https://vsmarketplacebadges.dev/downloads-short/ZaikinDenis.vscode-svnlens.png)](https://marketplace.visualstudio.com/items?itemName=ZaikinDenis.vscode-svnlens)
[![](https://vsmarketplacebadges.dev/rating-short/ZaikinDenis.vscode-svnlens.png)](https://marketplace.visualstudio.com/items?itemName=ZaikinDenis.vscode-svnlens)

# SVN Lens

## Features

### Inline Blame
Line-by-line information about file changes right at your cursor.
![Alt text](assets/blame1.png)

### Revision Column & Commit Highlight
Show a dedicated column with revision, author, and date on the left. Lines belonging to the same commit are grouped and color-coded. The column automatically highlights all other lines in the file that belong to the same commit as the line under your cursor.
![Alt text](assets/blame2.png)

## Extension Settings

* `svnlens.currentLine.format`: Format of the inline blame annotation.
* `svnlens.currentLine.dateFormat`: Date format for the inline blame annotation.
* `svnlens.revisionColumn.enabled`: Enable or disable the revision column and commit highlight.
* `svnlens.revisionColumn.format`: Format of the revision column text (default: `${revision} • ${author} • ${date}`).
* `svnlens.debounceMs`: Debounce delay (ms) before updating decorations after cursor moves.

PS: Write to me if you are interested in this extension and are missing any features.