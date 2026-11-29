import {createRequire} from 'node:module';
const dialogs=createRequire(import.meta.url)('../desktop/file-dialogs.cjs') as typeof import('../desktop/file-dialogs.cjs');
export const requestFileDialog=dialogs.requestFileDialog;
