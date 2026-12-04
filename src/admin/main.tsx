import React from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import { NotFoundScreen } from '../components/SpecialStates';

createRoot(document.getElementById('admin-root')!).render(
  <React.StrictMode>
    <NotFoundScreen
      onGoHome={() => {
        window.location.href = '/';
      }}
    />
  </React.StrictMode>
);
