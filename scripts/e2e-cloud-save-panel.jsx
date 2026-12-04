import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AccountPanel } from '../src/components/AccountPanel';
import { createEmptyProgress, loadPlayerProgress, savePlayerProgress } from '../src/storage/local-progress';

export function CloudSavePanelHarness() {
  const [progress, setProgress] = useState(() => createEmptyProgress('PC-014'));
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    void loadPlayerProgress('PC-014').then(({ progress: loaded }) => {
      if (!active) return;
      setProgress(loaded);
      setReady(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (ready) void savePlayerProgress(progress);
  }, [progress, ready]);

  useEffect(() => {
    window.__pcwAddLocalWorld = (worldId) => {
      setProgress((current) => current.completedWorldMissionIds.includes(worldId)
        ? current
        : { ...current, completedWorldMissionIds: [...current.completedWorldMissionIds, worldId] });
    };
    window.__pcwReadLocalProgress = async () => (await loadPlayerProgress('PC-014')).progress;
    return () => {
      delete window.__pcwAddLocalWorld;
      delete window.__pcwReadLocalProgress;
    };
  }, []);

  return <>
    <output id="cloud-panel-harness" data-status={ready ? 'ready' : 'loading'}>{ready ? 'ready' : 'loading'}</output>
    <AccountPanel open progress={progress} progressReady={ready} onClose={() => undefined} onRestore={setProgress} />
  </>;
}

createRoot(document.querySelector('#root')).render(<CloudSavePanelHarness />);
