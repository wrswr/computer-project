import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AccountPanel } from '../src/components/AccountPanel';
import { createEmptyProgress, loadPlayerProgress, savePlayerProgress } from '../src/storage/local-progress';
import { applySimulationCommand } from '../src/simulation/engine';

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
    window.__pcwSetSharedWorkload = (workload) => {
      setProgress((current) => {
        const result = applySimulationCommand(current.sharedComputer, { type: 'set-workload', workload });
        return result.accepted ? { ...current, sharedComputer: result.state } : current;
      });
    };
    window.__pcwSetModeProgress = () => {
      setProgress((current) => ({
        ...current,
        completedCaseIds: ['PC-014'],
        builderCompleted: true,
        builderCompletedChallengeIds: ['BUILD-1080P-001'],
        towerDefenseWins: 2,
        bootEscapeCompletions: 1,
      }));
    };
    window.__pcwSetClinicReports = (reports) => {
      setProgress((current) => ({ ...current, clinicCaseRecords: reports,
        completedCaseIds: reports.map((report) => report.caseId) }));
    };
    window.__pcwSetMixedHistory = (history) => {
      setProgress((current) => ({ ...current, clinicCaseRecords: history.clinicCaseRecords,
        bootEscapeRuns: history.bootEscapeRuns }));
    };
    window.__pcwSetOversize = (enabled) => {
      setProgress((current) => {
        const next = { ...current };
        if (enabled) next.__testPadding = 'x'.repeat(4000001);
        else delete next.__testPadding;
        return next;
      });
    };
    window.__pcwReadLocalProgress = async () => (await loadPlayerProgress('PC-014')).progress;
    return () => {
      delete window.__pcwAddLocalWorld;
      delete window.__pcwSetSharedWorkload;
      delete window.__pcwSetModeProgress;
      delete window.__pcwSetClinicReports;
      delete window.__pcwSetMixedHistory;
      delete window.__pcwSetOversize;
      delete window.__pcwReadLocalProgress;
    };
  }, []);

  return <>
    <output id="cloud-panel-harness" data-status={ready ? 'ready' : 'loading'} data-oversize={Boolean(progress.__testPadding)}>{ready ? 'ready' : 'loading'}</output>
    <AccountPanel open progress={progress} progressReady={ready} onClose={() => undefined} onRestore={setProgress} />
  </>;
}

createRoot(document.querySelector('#root')).render(<CloudSavePanelHarness />);
