import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './fonts.css';
import './theme.css';
import './views/PlayerHub.css';
import './index.css';
import './design.css';
import './mobile.css';
import './polish.css';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
