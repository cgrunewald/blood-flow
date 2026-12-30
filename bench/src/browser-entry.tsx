import '@grunewaldlabs/blood-flow-core/style.css';
import { hydrateRoot } from 'react-dom/client';
import { Page, starts } from './server';
const problems: string[] = [];
Object.assign(window, { starts, problems, take: () => hydrateRoot(document.getElementById('root')!, <Page auto={location.pathname === '/auto'} />, { onRecoverableError: (e) => problems.push(String(e)) }) });
