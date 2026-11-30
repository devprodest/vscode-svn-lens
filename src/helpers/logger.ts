import { ExtensionContext, LogOutputChannel, window } from 'vscode';

let logChannel: LogOutputChannel | undefined;

export const activateLogger = (context: ExtensionContext, logChannelName: string) => {
    logChannel = window.createOutputChannel(logChannelName, { log: true });
    context.subscriptions.push(logChannel);
};

const stringify = (v: unknown): string =>
    v instanceof Error ? v.message : typeof v === "string" ? v : JSON.stringify(v);

export const log = (message: string, ...args: unknown[]) => {
    if (logChannel) {
        logChannel.appendLine(message);
        if (args.length > 0) logChannel.appendLine(`Args: ${args.map(stringify).join(", ")}`);
    } else {
        console.log(message, ...args);
    }
};

export const error = (message: string | Error, ...args: unknown[]) => {
    const text = stringify(message);
    if (logChannel) {
        logChannel.appendLine(`Error: ${text}`);
        if (args.length > 0) logChannel.appendLine(`Args: ${args.map(stringify).join(", ")}`);
    } else {
        console.error(text, ...args);
    }
};