import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppRoot } from './App.js';
import './styles.css';

const raiz = document.getElementById('root');
if (raiz) {
  createRoot(raiz).render(
    <StrictMode>
      <AppRoot />
    </StrictMode>,
  );
}
