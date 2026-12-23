import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { App, startApp } from './App.tsx';
import './styles.css';

let started = false;

function Root() {
  useEffect(() => {
    if (started) return;
    started = true;
    startApp();
  }, []);
  return <App />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
