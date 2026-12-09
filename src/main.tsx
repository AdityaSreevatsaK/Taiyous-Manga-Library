import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './scroll-spine.css';
const root = document.getElementById('root');
if (!root) throw new Error('Application root missing');
createRoot(root).render(<React.StrictMode><App /></React.StrictMode>);
