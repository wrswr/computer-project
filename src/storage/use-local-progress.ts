import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { SaveRecovery, PlayerProgress } from './local-progress';
import { createEmptyProgress } from './initial-progress';

export type SaveStatus = 'loading' | 'ready' | 'saving' | 'saved' | 'error' | 'recovery';

export function useLocalProgress(firstCaseId: string) {
  const initialProgress = createEmptyProgress(firstCaseId);
  const progressRef = useRef(initialProgress);
  const sequenceRef = useRef(0);
  const writeInFlightRef = useRef(false);
  const recoveryRef = useRef<SaveRecovery | null>(null);
  const loadedRef = useRef(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [progress, setProgress] = useState(initialProgress);
  const [recovery, setRecovery] = useState<SaveRecovery | null>(null);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<SaveStatus>('loading');

  // Start storage initialization at commit, even when the browser defers passive
  // effects until a paint (for example after a background-tab reload).
  useLayoutEffect(() => {
    let mounted = true;

    import('./local-progress').then(({ loadPlayerProgress }) => loadPlayerProgress(firstCaseId))
      .then(({ progress: loaded, hasSavedData, recovery: recoveryNotice }) => {
        if (!mounted) return;
        loadedRef.current = true;
        progressRef.current = loaded;
        recoveryRef.current = recoveryNotice;
        setRecovery(recoveryNotice);
        setProgress(loaded);
        setStatus(recoveryNotice ? 'recovery' : hasSavedData ? 'saved' : 'ready');
        setReady(true);
      })
      .catch(() => {
        if (!mounted) return;
        setStatus('error');
        setReady(false);
      });

    return () => {
      mounted = false;
    };
  }, [firstCaseId, loadAttempt]);

  const retryLoad = useCallback(() => {
    if (loadedRef.current) return;
    setStatus('loading');
    setLoadAttempt((attempt) => attempt + 1);
  }, []);

  const flushLatestProgress = useCallback(function flushLatestProgressCallback() {
    if (writeInFlightRef.current) return;
    writeInFlightRef.current = true;

    void (async () => {
      let savedSequence = -1;
      let attemptedSequence = -1;
      let failed = false;
      try {
        const { savePlayerProgress } = await import('./local-progress');
        do {
          attemptedSequence = sequenceRef.current;
          await savePlayerProgress(progressRef.current);
          savedSequence = attemptedSequence;
        } while (savedSequence !== sequenceRef.current);
        setStatus('saved');
      } catch {
        failed = true;
        setStatus('error');
      } finally {
        writeInFlightRef.current = false;
        const newerProgressArrived = savedSequence !== sequenceRef.current;
        const progressChangedDuringFailure = failed && attemptedSequence !== sequenceRef.current;
        if (newerProgressArrived && (!failed || progressChangedDuringFailure)) flushLatestProgressCallback();
      }
    })();
  }, []);

  const updateProgress = useCallback((updater: (current: PlayerProgress) => PlayerProgress) => {
    if (!loadedRef.current || recoveryRef.current) return progressRef.current;
    const current = progressRef.current;
    const next = updater(current);
    if (next === current) return current;
    progressRef.current = next;
    setProgress(next);

    sequenceRef.current += 1;
    setStatus('saving');
    flushLatestProgress();

    return next;
  }, [flushLatestProgress]);

  const retrySave = useCallback(() => {
    if (!loadedRef.current || recoveryRef.current || writeInFlightRef.current) return;
    setStatus('saving');
    flushLatestProgress();
  }, [flushLatestProgress]);

  const resolveRecovery = useCallback(async (originalSnapshotExported = false) => {
    const pending = recoveryRef.current;
    if (!pending) return true;
    if (!originalSnapshotExported) return false;
    setStatus('saving');
    try {
      const { resolveSaveRecovery } = await import('./local-progress');
      await resolveSaveRecovery(progressRef.current, pending.id);
      recoveryRef.current = null;
      setRecovery(null);
      setStatus('saved');
      return true;
    } catch {
      setStatus('error');
      return false;
    }
  }, []);

  return { progress, ready, status, updateProgress, recovery, resolveRecovery, retryLoad, retrySave };
}
