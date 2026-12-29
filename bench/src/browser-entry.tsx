import '@blood-flow/core/style.css';
import { hydrateRoot } from 'react-dom/client';
import { Page, starts } from './server';
const problems: string[] = [];
Object.assign(window, { starts, problems, take: () => hydrateRoot(document.getElementById('root')!, <Page />, { onRecoverableError: (e) => problems.push(String(e)) }) });
