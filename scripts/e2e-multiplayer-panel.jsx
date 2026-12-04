import { createRoot } from 'react-dom/client';
import '../src/App.css';
import '../src/index.css';
import { MultiplayerRoom } from '../src/components/MultiplayerRoom';

export function MultiplayerPanelHarness() {
  return <>
    <output id="multiplayer-panel-harness" data-status="ready">ready</output>
    <MultiplayerRoom onOpenAccount={() => undefined} />
  </>;
}

createRoot(document.querySelector('#root')).render(<MultiplayerPanelHarness />);
