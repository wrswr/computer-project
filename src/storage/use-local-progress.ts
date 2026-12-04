import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createEmptyProgress,
  loadPlayerProgress,
  resolveSaveRecovery,
  savePlayerProgress,
  type SaveRecovery,
  type PlayerProgress,
} from './local-progress';

export type SaveStatus = 'loading' | 'ready' | 'saving' | 'saved' | 'error' | 'recovery';

export function useLocalProgress(firstCaseId: string) {
  const initialProgress = createEmptyProgress(firstCaseId);
  const progressRef = useRef(initialProgress);
  const sequenceRef = useRef(0);
  const writeQueueRef = useRef(Promise.resolve());
  const recoveryRef = useRef<SaveRecovery | null>(null);
  const [progress, setProgress] = useState(initialProgress);
  const [recovery, setRecovery] = useState<SaveRecovery | null>(null);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<SaveStatus>('loading');

  useEffect(() => {
    let mounted = true;

    loadPlayerProgress(firstCaseId)
      .then(({ progress: loaded, hasSavedData, recovery: recoveryNotice }) => {
        if (!mounted) return;
        progressRef.current = loaded;
        recoveryRef.current = recoveryNotice;
        setRecovery(recoveryNotice);
        setProgress(loaded);
        setStatus(recoveryNotice ? 'recovery' : hasSavedData ? 'saved' : 'ready');
      })
      .catch(() => {
        if (mounted) setStatus('error');
      })
      .finally(() => {
        if (mounted) setReady(true);
      });

    return () => {
      mounted = false;
    };
  }, [firstCaseId]);

  const updateProgress = useCallback((updater: (current: PlayerProgress) => PlayerProgress) => {
    if (recoveryRef.current) return progressRef.current;
    const next = updater(progressRef.current);
    progressRef.current = next;
    setProgress(next);

    const sequence = ++sequenceRef.current;
    setStatus('saving');
    writeQueueRef.current = writeQueueRef.current
      .catch(() => undefined)
      .then(() => savePlayerProgress(next))
      .then(() => {
        if (sequence === sequenceRef.current) setStatus('saved');
      })
      .catch(() => {
        if (sequence === sequenceRef.current) setStatus('error');
      });

    return next;
  }, []);

  const resolveRecovery = useCallback(async (originalSnapshotExported = false) => {
    const pending = recoveryRef.current;
    if (!pending) return true;
    if (!originalSnapshotExported) return false;
    setStatus('saving');
    try {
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

  return { progress, ready, status, updateProgress, recovery, resolveRecovery };
}
