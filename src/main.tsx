import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { localSampleAllowed } from './domain/signIn';
import './scroll-spine.css';
const root = document.getElementById('root');
if (!root) throw new Error('Application root missing');
const allowDemo=localSampleAllowed(window.location.hostname,window.location.search);
createRoot(root).render(<React.StrictMode><App initialDemo={allowDemo} allowDemo={allowDemo}/></React.StrictMode>);
