import { Uri } from 'vscode';
import { existsSync, openSync, readSync, closeSync } from "fs";

export const fileExists = (filePath: Uri): boolean => existsSync(filePath.fsPath);

const binaryCache = new Map<string, boolean>();

export const isBinaryFile = (filePath: Uri): boolean => {
    const key = filePath.fsPath;
    const cached = binaryCache.get(key);
    if (cached !== undefined) return cached;

    let result = false;
    try {
        const fd = openSync(key, 'r');
        try {
            const buf = Buffer.alloc(8000);
            const bytesRead = readSync(fd, buf, 0, 8000, 0);
            for (let i = 0; i < bytesRead; i++) {
                if (buf[i] === 0) { result = true; break; }
            }
        } finally {
            closeSync(fd);
        }
    } catch {
        result = false;
    }
    binaryCache.set(key, result);
    return result;
};