import { homedir } from 'node:os';
import { resolve } from 'node:path';
export const dataDir = resolve(process.env.GRINGOSS_DATA_DIR || resolve(process.env.LOCALAPPDATA || homedir(), 'GringossBarbearia', 'data'));
