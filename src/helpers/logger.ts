import { ExtensionContext, LogOutputChannel, window } from 'vscode';


let logChannel: LogOutputChannel | undefined;

export { activateLogger, log, error };

const activateLogger = (context: ExtensionContext, logChannelName: string) => {
    logChannel = window.createOutputChannel(logChannelName, { log: true });
    context.subscriptions.push(logChannel);
};

const stringify = (v: unknown): string =>
    v instanceof Error ? v.message : typeof v === "string" ? v : JSON.stringify(v);

const log = (message: string, ...args: unknown[]) => {
    if (logChannel) {
        logChannel.appendLine(message);
        if (args.length > 0) logChannel.appendLine(`Args: ${args.map(stringify).join(", ")}`);
    } else {
        console.log(message, ...args);
    }
};

const error = (message: string | Error, ...args: unknown[]) => {
    const text = stringify(message);
    if (logChannel) {
        logChannel.appendLine(`Error: ${text}`);
        if (args.length > 0) logChannel.appendLine(`Args: ${args.map(stringify).join(", ")}`);
    } else {
        console.error(text, ...args);
    }
};