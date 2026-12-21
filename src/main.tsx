import { createRoot } from 'react-dom/client';
import { StoreProvider } from './data/store.tsx';
import { App } from './App.tsx';
import './styles.css';
import { initUpdates } from './update.ts';

createRoot(document.getElementById('root')!).render(
  <StoreProvider>
    <App />
  </StoreProvider>,
);

// Service worker and updates (see src/update.ts): checks on launch, on return to the foreground and when back
// online. Updates never apply mid-workout.
initUpdates();
