import {
    CodeLens, CodeLensProvider, Event, EventEmitter,
    Range, TextDocument, Uri,
} from "vscode";

export class RevisionCodeLensProvider implements CodeLensProvider {
    private readonly _onDidChange = new EventEmitter<void>();
    readonly onDidChangeCodeLenses: Event<void> = this._onDidChange.event;

    constructor(
        private readonly isEnabled: (uri: Uri) => boolean,
        private readonly hasBlame: (uri: Uri) => boolean,
    ) {}

    refresh(): void {
        this._onDidChange.fire();
    }

    provideCodeLenses(doc: TextDocument): CodeLens[] {
        if (doc.uri.scheme !== "file") return [];
        if (!this.hasBlame(doc.uri)) return [];

        const enabled = this.isEnabled(doc.uri);

        return [
            new CodeLens(new Range(0, 0, 0, 0), {
                command: "svnlens.toggleRevisionColumn",
                title: enabled ? "$(eye-closed) Hide revisions" : "$(eye) Show revisions",
            })
        ];
    }
}