/// <reference types="vite/client" />
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

// Ferramenta de desenvolvimento: o carregamento de testes é removido do bundle de produção.
// A condição é substituída estaticamente pelo Vite, de modo que o import dinâmico e o
// próprio `tests/testRunner` não entram no build publicado.
if (import.meta.env.DEV) {
  (window as any).loadAndRunTests = async () => {
    console.log('⏳ Carregando módulo de testes...');
    try {
      const testModule = await import('./tests/testRunner');
      testModule.runTests();
    } catch (error) {
      console.error('Falha ao carregar testes:', error);
    }
  };
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Não foi possível encontrar o elemento root para montar a aplicação");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);