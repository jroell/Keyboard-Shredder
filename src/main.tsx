import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
// Order matters: a later file wins when two rules are equally specific.
import './styles/tokens.css';
import './styles/base.css';
import './styles/title.css';
import './styles/menu.css';
import './styles/songs.css';
import './styles/tour.css';
import './styles/academy.css';
import './styles/party.css';
import './styles/locker.css';
import './styles/settings.css';
import './styles/create.css';
import './styles/stage.css';
import './styles/hud.css';
import './styles/results.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
