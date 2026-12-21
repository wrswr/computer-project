import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';
import { GameLoadBoundary } from './components/GameLoadBoundary';
import './components/AdventurePcPolish.css';
import './components/AdventureQ5.css';
import './components/PcDesktopScale.css';
import './components/AdventureDesktopScale.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <GameLoadBoundary><App /></GameLoadBoundary>
  </React.StrictMode>,
);
