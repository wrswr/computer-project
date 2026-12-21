import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';
import { GameLoadBoundary } from './components/GameLoadBoundary';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <GameLoadBoundary><App /></GameLoadBoundary>
  </React.StrictMode>,
);
