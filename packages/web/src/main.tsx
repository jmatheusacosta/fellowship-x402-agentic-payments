import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppRoot } from './App.js';
import './styles/tokens.css';
import './styles/base.css';
import './styles/componentes.css';

const raiz = document.getElementById('root');
if (raiz) {
  createRoot(raiz).render(
    <StrictMode>
      <AppRoot />
    </StrictMode>,
  );
}
