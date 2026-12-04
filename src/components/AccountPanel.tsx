import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import {
  clearCloudSyncCheckpoint,
  loadCloudSyncCheckpoint,
  normalizePlayerProgress,
  saveCloudSyncCheckpoint,
  type PlayerProgress,
} from '../storage/local-progress';
import {
  ApiError,
  getCloudSave,
  getCurrentAccount,
  getLeaderboard,
  confirmAccountEmail,
  completePasswordReset,
  deletePlayerAccount,
  loginAccount,
  logoutAccount,
  putCloudSave,
  registerAccount,
  requestPasswordReset,
  resendVerificationEmail,
  updateAccountProfile,
  type AccountUser,
} from '../storage/cloud-progress';

type AccountPanelProps = {
  open: boolean;
  progress: PlayerProgress;
  progressReady: boolean;
  onClose: () => void;
  onRestore: (progress: PlayerProgress) => void;
};

type CloudState = 'guest' | 'loading' | 'choose' | 'syncing' | 'synced' | 'conflict' | 'offline';
type AuthView = 'credentials' | 'forgot' | 'reset';
type LeaderboardEntry = { rank: number; nickname: string; best_score: string | number; achieved_at: string };

const friendlyError = (error: unknown) => {
  if (error instanceof ApiError) {
    if (error.code === 'invalid_credentials') return '邮箱或密码不正确。';
    if (error.code === 'email_already_registered') return '这个邮箱已经注册，请直接登录。';
    if (error.code === 'email_not_verified') return '请先完成邮箱验证，再登录。';
    if (error.code === 'auth_email_not_configured') return '服务端尚未配置邮件服务，账号功能暂不可用。';
    if (error.code === 'auth_email_delivery_failed') return '验证邮件暂时发送失败。账号已保留，请稍后重发。';
    if (error.code === 'invalid_or_expired_token') return '链接已失效或已使用，请重新申请。';
    if (error.code === 'cloud_save_conflict') return '云端存档刚刚被另一台设备更新，请重新读取后再选择。';
    if (error.code === 'cloud_account_context_changed') return '账号登录状态已变化，本次云档读写已取消。请刷新页面后重新确认存档；本机进度仍保留。';
    if (error.status === 429) return '操作太频繁，请稍后再试。';
    if (error.status >= 500) return '服务暂时不可用，请稍后重试。';
  }
  if (error instanceof TypeError) return '无法连接服务器；本机进度仍保存在此浏览器。';
  return error instanceof Error ? error.message : '操作失败，请稍后重试。';
};

const syncPreferenceKey = (userId: string) => `pcw-cloud-sync-enabled:${userId}`;
const activeSyncAccountKey = 'pcw-cloud-sync-active-account';
function hasCloudSyncPreference(userId: string): boolean {
  try { return window.localStorage.getItem(syncPreferenceKey(userId)) === 'yes'; }
  catch { return false; }
}
function setCloudSyncPreference(userId: string, enabled: boolean) {
  try {
    if (enabled) window.localStorage.setItem(syncPreferenceKey(userId), 'yes');
    else window.localStorage.removeItem(syncPreferenceKey(userId));
  } catch { /* Sync still works for this page; the player can choose again after a reload. */ }
}
function hasActiveSyncAccount(userId: string): boolean {
  try { return window.localStorage.getItem(activeSyncAccountKey) === userId; }
  catch { return false; }
}
function setActiveSyncAccount(userId: string) {
  try { window.localStorage.setItem(activeSyncAccountKey, userId); }
  catch { /* Server-side account context still protects every cloud request. */ }
}
function clearActiveSyncAccount(userId: string) {
  try {
    if (window.localStorage.getItem(activeSyncAccountKey) === userId) window.localStorage.removeItem(activeSyncAccountKey);
  } catch { /* The next sign-in will require an explicit save choice. */ }
}
const isAccountContextChanged = (error: unknown) => error instanceof ApiError && error.code === 'cloud_account_context_changed';
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return '{' + Object.keys(record).sort().map((key) => JSON.stringify(key) + ':' + stableJson(record[key])).join(',') + '}';
  }
  return JSON.stringify(value) ?? 'null';
}

export function AccountPanel({ open, progress, progressReady, onClose, onRestore }: AccountPanelProps) {
  const initialAuthParams = new URLSearchParams(window.location.search);
  const [account, setAccount] = useState<AccountUser | null>(null);
  const [cloudState, setCloudState] = useState<CloudState>('loading');
  const [remoteProgress, setRemoteProgress] = useState<PlayerProgress | null>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(() => initialAuthParams.has('password_reset') ? '请设置新的账号密码。' : '');
  const [busy, setBusy] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [authView, setAuthView] = useState<AuthView>(() => initialAuthParams.has('password_reset') ? 'reset' : 'credentials');
  const [verificationPending, setVerificationPending] = useState(false);
  const [resetToken, setResetToken] = useState(() => initialAuthParams.get('password_reset') ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [nickname, setNickname] = useState('维修学徒');
  const [syncEnabled, setSyncEnabled] = useState(false);
  const lastSyncedJson = useRef('');
  const syncInFlight = useRef(false);
  const retryAfterSync = useRef(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const localJson = stableJson(progress);
  const latestProgress = useRef(progress);
  const [boardMode, setBoardMode] = useState('precision');
  const [boardBuildChallenge, setBoardBuildChallenge] = useState('BUILD-1080P-001');
  const [boardEntries, setBoardEntries] = useState<LeaderboardEntry[]>([]);
  const [boardLoaded, setBoardLoaded] = useState(false);
  const [boardBusy, setBoardBusy] = useState(false);

  useEffect(() => { latestProgress.current = progress; }, [progress]);

  const inspectCloud = useCallback(async (user: AccountUser) => {
    setCloudState('loading');
    setError('');
    try {
      const [save, checkpoint] = await Promise.all([
        getCloudSave(user.id),
        loadCloudSyncCheckpoint(user.id),
      ]);
      setRemoteProgress(save?.progress ?? null);
      setRevision(save?.revision ?? 0);
      const local = latestProgress.current;
      const localSnapshot = stableJson(local);
      const optedIn = hasCloudSyncPreference(user.id);
      const activeDeviceAccount = hasActiveSyncAccount(user.id);
      if (optedIn && activeDeviceAccount && checkpoint) {
        const baseline = stableJson(checkpoint.progress);
        const localChanged = localSnapshot !== baseline;
        const remoteChanged = save ? stableJson(save.progress) !== baseline : checkpoint.revision > 0;
        if (localChanged && remoteChanged) {
          setSyncEnabled(false);
          setCloudState('conflict');
          setError('本机与云端都在上次同步后发生了变化；请选择一份，并可先下载两份备份。');
          setNotice('检测到两个独立更新，未覆盖任一存档。');
          return;
        }
        if (localChanged && !remoteChanged) {
          syncInFlight.current = true;
          setSyncEnabled(true);
          setCloudState('syncing');
          try {
            const uploaded = await putCloudSave(user.id, local, save?.revision ?? 0);
            await saveCloudSyncCheckpoint(user.id, { revision: uploaded.revision, progress: local });
            setRevision(uploaded.revision);
            setRemoteProgress(local);
            lastSyncedJson.current = localSnapshot;
            setCloudState('synced');
            setNotice('已续传这台设备尚未同步的进度。');
          } catch (syncError) {
            const conflict = syncError instanceof ApiError && syncError.status === 409 && !isAccountContextChanged(syncError);
            if (isAccountContextChanged(syncError)) {
              setSyncEnabled(false);
              setCloudSyncPreference(user.id, false);
            }
            setCloudState(conflict ? 'conflict' : 'offline');
            setError(conflict ? '云端在续传期间又有更新；两份存档均保留，请重新选择。' : friendlyError(syncError));
            if (conflict) {
              try {
                const latest = await getCloudSave(user.id);
                setRemoteProgress(latest?.progress ?? null);
                setRevision(latest?.revision ?? 0);
              } catch { /* Keep the local progress and prior checkpoint for the next retry. */ }
            }
          } finally { syncInFlight.current = false; }
          return;
        }
        if (!localChanged && remoteChanged) {
          setSyncEnabled(false);
          setCloudState('choose');
          setNotice('另一台设备有新进度；请选择先下载云端备份，或保留本机。');
          return;
        }
        if (save) await saveCloudSyncCheckpoint(user.id, { revision: save.revision, progress: save.progress });
        lastSyncedJson.current = localSnapshot;
        setSyncEnabled(true);
        setCloudState('synced');
        setNotice('已恢复此账号的自动同步；本机与云端进度一致。');
      } else if (optedIn && activeDeviceAccount && save && stableJson(save.progress) === localSnapshot) {
        await saveCloudSyncCheckpoint(user.id, { revision: save.revision, progress: save.progress });
        lastSyncedJson.current = localSnapshot;
        setSyncEnabled(true);
        setCloudState('synced');
        setNotice('已恢复此账号的自动同步；本机与云端进度一致。');
      } else {
        setSyncEnabled(false);
        lastSyncedJson.current = '';
        setCloudState('choose');
        setNotice(activeDeviceAccount
          ? save ? '发现云端进度。请选择保留云端，或用这台设备覆盖云端。' : '账号已连接。可以把当前这台设备的本机进度上传为云存档。'
          : '此浏览器最近同步过另一个账号。为避免本机进度串到错误账号，请先比较两份存档并重新选择。');
      }
    } catch (loadError) {
      setCloudState('offline');
      if (isAccountContextChanged(loadError)) {
        setSyncEnabled(false);
        setCloudSyncPreference(user.id, false);
      }
      setError(friendlyError(loadError));
    }
  }, []);

  useEffect(() => {
    if (!progressReady) return;
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const verificationToken = params.get('email_verify');
    const passwordToken = params.get('password_reset');
    if (verificationToken || passwordToken) {
      params.delete('email_verify');
      params.delete('password_reset');
      const query = params.toString();
      window.history.replaceState(window.history.state, '', window.location.pathname + (query ? '?' + query : '') + window.location.hash);
      if (verificationToken) {
        confirmAccountEmail(verificationToken)
          .then(async (user) => {
            if (!active) return;
            setAccount(user);
            setNotice('邮箱验证成功，账号已登录。');
            await inspectCloud(user);
          })
          .catch((tokenError) => { if (active) setError(friendlyError(tokenError)); });
      }
      return () => { active = false; };
    }
    getCurrentAccount()
      .then(async (user) => {
        if (!active) return;
        setAccount(user);
        if (user) await inspectCloud(user);
        else setCloudState('guest');
      })
      .catch((loadError) => {
        if (!active) return;
        setCloudState('offline');
        setError(friendlyError(loadError));
      });
    return () => { active = false; };
  }, [inspectCloud, progressReady]);

  useEffect(() => {
    if (cloudState !== 'offline') return;
    const retryWhenOnline = () => {
      setError('');
      if (syncInFlight.current) {
        retryAfterSync.current = true;
        return;
      }
      if (account && syncEnabled) {
        setRetryNonce((value) => value + 1);
      } else if (account) {
        void inspectCloud(account);
      } else {
        getCurrentAccount()
          .then(async (user) => {
            setAccount(user);
            if (user) await inspectCloud(user);
            else setCloudState('guest');
          })
          .catch((loadError) => {
            setCloudState('offline');
            setError(friendlyError(loadError));
          });
      }
    };
    window.addEventListener('online', retryWhenOnline);
    return () => window.removeEventListener('online', retryWhenOnline);
  }, [account, cloudState, inspectCloud, syncEnabled]);

  useEffect(() => {
    if (!account || !syncEnabled || cloudState === 'conflict') return;
    if (localJson === lastSyncedJson.current) return;
    const timer = window.setTimeout(() => {
      if (syncInFlight.current) {
        retryAfterSync.current = true;
        return;
      }
      syncInFlight.current = true;
      setCloudState('syncing');
      putCloudSave(account.id, progress, revision)
        .then(async (save) => {
          await saveCloudSyncCheckpoint(account.id, { revision: save.revision, progress });
          lastSyncedJson.current = localJson;
          setRevision(save.revision);
          setRemoteProgress(progress);
          setCloudState('synced');
          setError('');
        })
        .catch(async (saveError) => {
          const conflict = saveError instanceof ApiError && saveError.status === 409 && !isAccountContextChanged(saveError);
          if (isAccountContextChanged(saveError)) {
            setSyncEnabled(false);
            setCloudSyncPreference(account.id, false);
          }
          setCloudState(conflict ? 'conflict' : 'offline');
          setError(friendlyError(saveError));
          if (conflict) {
            try {
              const latest = await getCloudSave(account.id);
              setRemoteProgress(latest?.progress ?? null);
              setRevision(latest?.revision ?? 0);
            } catch { /* The visible conflict state keeps both copies untouched. */ }
          }
        })
        .finally(() => {
          syncInFlight.current = false;
          if (retryAfterSync.current) {
            retryAfterSync.current = false;
            setRetryNonce((value) => value + 1);
          }
        });
    }, 650);
    return () => window.clearTimeout(timer);
  }, [account, cloudState, localJson, progress, retryNonce, revision, syncEnabled]);

  async function submitCredentials(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const user = registering
        ? await registerAccount({ email, password, nickname })
        : await loginAccount({ email, password });
      if (!user) {
        setPassword('');
        setVerificationPending(true);
        setRegistering(false);
        setAuthView('credentials');
        setNotice('验证邮件已发送。点击邮件中的链接后即可登录并同步存档。');
        return;
      }
      setAccount(user);
      setPassword('');
      setSyncEnabled(false);
      await inspectCloud(user);
    } catch (submitError) {
      setError(friendlyError(submitError));
      if (submitError instanceof ApiError && ['email_not_verified', 'auth_email_delivery_failed'].includes(submitError.code)) setVerificationPending(true);
    } finally {
      setBusy(false);
    }
  }

  async function resendVerification() {
    setBusy(true);
    setError('');
    try {
      await resendVerificationEmail(email);
      setNotice('如果这个邮箱需要验证，新的验证链接已发送。请检查收件箱。');
    } catch (resendError) {
      setError(friendlyError(resendError));
    } finally {
      setBusy(false);
    }
  }

  async function submitResetRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await requestPasswordReset(email);
      setNotice('如果该邮箱已有已验证账号，密码重置链接将发送到邮箱。');
    } catch (requestError) {
      setError(friendlyError(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function submitReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await completePasswordReset(resetToken, newPassword);
      setResetToken('');
      setNewPassword('');
      setAuthView('credentials');
      setRegistering(false);
      setNotice('密码已重置。所有旧设备会话已退出，请使用新密码登录。');
      setError('');
    } catch (resetError) {
      setError(friendlyError(resetError));
    } finally {
      setBusy(false);
    }
  }

  async function uploadLocal() {
    if (!account || syncInFlight.current) return;
    syncInFlight.current = true;
    setBusy(true);
    setCloudState('syncing');
    setError('');
    try {
      const save = await putCloudSave(account.id, progress, revision);
      await saveCloudSyncCheckpoint(account.id, { revision: save.revision, progress });
      setRevision(save.revision);
      lastSyncedJson.current = stableJson(progress);
      setRemoteProgress(progress);
      setSyncEnabled(true);
      setCloudSyncPreference(account.id, true);
      setActiveSyncAccount(account.id);
      setCloudState('synced');
      setNotice('本机游戏进度已上传。之后的战役与挑战记录会自动同步，并用版本号保护不同设备的更新。');
    } catch (uploadError) {
      const conflict = uploadError instanceof ApiError && uploadError.status === 409 && !isAccountContextChanged(uploadError);
      if (isAccountContextChanged(uploadError)) {
        setSyncEnabled(false);
        setCloudSyncPreference(account.id, false);
      }
      setCloudState(conflict ? 'conflict' : 'offline');
      setError(friendlyError(uploadError));
      if (conflict) {
        try {
          const latest = await getCloudSave(account.id);
          setRemoteProgress(latest?.progress ?? null);
          setRevision(latest?.revision ?? 0);
        } catch { /* The conflict panel keeps the local copy available for retry or backup. */ }
      }
    } finally {
      syncInFlight.current = false;
      if (retryAfterSync.current) {
        retryAfterSync.current = false;
        setRetryNonce((value) => value + 1);
      }
      setBusy(false);
    }
  }

  function exportLocalBackup() {
    exportProgressBackup(progress, 'local');
  }

  function exportProgressBackup(value: PlayerProgress, label: string) {
    const content = JSON.stringify(value, null, 2);
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pc-world-${label}-save-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importLocalBackup(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      if (file.size > 500_000) throw new Error('备份文件超过 500 KB，无法导入。');
      const normalized = normalizePlayerProgress(JSON.parse(await file.text()));
      if (!normalized) throw new Error('备份格式或版本不受支持，本机存档没有更改。');
      onRestore(normalized);
      setSyncEnabled(false);
      lastSyncedJson.current = '';
      if (account) {
        setCloudSyncPreference(account.id, false);
        clearActiveSyncAccount(account.id);
        await inspectCloud(account);
      }
      setNotice('本机存档已从备份恢复。云端副本未覆盖；如需同步，请在上方选择后手动上传。');
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : '读取备份失败。');
    } finally {
      setBusy(false);
      input.value = '';
    }
  }

  async function restoreCloud() {
    if (!remoteProgress || !account) return;
    try {
      await saveCloudSyncCheckpoint(account.id, { revision, progress: remoteProgress });
    } catch (checkpointError) {
      setError(friendlyError(checkpointError));
      return;
    }
    onRestore(remoteProgress);
    lastSyncedJson.current = stableJson(remoteProgress);
    setSyncEnabled(true);
    setCloudSyncPreference(account.id, true);
    setActiveSyncAccount(account.id);
    setCloudState('synced');
    setNotice('已将云端进度恢复到本机；本机后续变化会自动同步。');
    setError('');
  }

  async function resolveCloudConflict(source: 'local' | 'cloud') {
    if (!account || syncInFlight.current) return;
    syncInFlight.current = true;
    setBusy(true);
    setCloudState('syncing');
    setError('');
    setNotice(source === 'local' ? '正在用本机副本写入修订版…' : '正在读取最新云端版本…');
    try {
      if (source === 'cloud') {
        const latest = await getCloudSave(account.id);
        setRemoteProgress(latest?.progress ?? null);
        setRevision(latest?.revision ?? 0);
        if (!latest) {
          setCloudState('choose');
          setSyncEnabled(false);
          setNotice('云端存档已不存在。本机存档仍保留，请重新选择上传。');
          return;
        }
        await saveCloudSyncCheckpoint(account.id, { revision: latest.revision, progress: latest.progress });
        onRestore(latest.progress);
        lastSyncedJson.current = stableJson(latest.progress);
        setSyncEnabled(true);
        setCloudSyncPreference(account.id, true);
        setActiveSyncAccount(account.id);
        setCloudState('synced');
        setNotice('已从最新云端修订恢复本机；本机进度后续会自动同步。');
        return;
      }
      const save = await putCloudSave(account.id, progress, revision);
      await saveCloudSyncCheckpoint(account.id, { revision: save.revision, progress });
      const snapshot = stableJson(progress);
      setRevision(save.revision);
      setRemoteProgress(progress);
      lastSyncedJson.current = snapshot;
      setSyncEnabled(true);
      setCloudSyncPreference(account.id, true);
      setActiveSyncAccount(account.id);
      setCloudState('synced');
      setNotice('本机存档已写入最新云端修订，之后此设备的进度会自动同步。');
    } catch (resolutionError) {
      const conflict = resolutionError instanceof ApiError && resolutionError.status === 409 && !isAccountContextChanged(resolutionError);
      if (isAccountContextChanged(resolutionError)) {
        setSyncEnabled(false);
        setCloudSyncPreference(account.id, false);
      }
      setCloudState(conflict ? 'conflict' : 'offline');
      setError(friendlyError(resolutionError));
      if (conflict) {
        try {
          const newest = await getCloudSave(account.id);
          setRemoteProgress(newest?.progress ?? null);
          setRevision(newest?.revision ?? 0);
        } catch { /* Keep both visible copies untouched until the player chooses again. */ }
      }
    } finally {
      syncInFlight.current = false;
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    try {
      await logoutAccount();
      if (account) {
        setCloudSyncPreference(account.id, false);
        clearActiveSyncAccount(account.id);
      }
      setAccount(null);
      setSyncEnabled(false);
      setRemoteProgress(null);
      setCloudState('guest');
      setNotice('已退出账号。本机存档仍保留。');
    } catch (logoutError) {
      setError(friendlyError(logoutError));
    } finally {
      setBusy(false);
    }
  }

  async function removeAccount() {
    if (!account || deleteConfirmation !== '删除 PC WORLD 账号' || !deletePassword || busy) return;
    const previousSyncState = syncEnabled;
    setSyncEnabled(false);
    setBusy(true);
    setError('');
    try {
      await deletePlayerAccount(deletePassword);
      if (account) {
        setCloudSyncPreference(account.id, false);
        clearActiveSyncAccount(account.id);
        try { await clearCloudSyncCheckpoint(account.id); }
        catch { /* The server account is already deleted; stale local sync metadata is harmless. */ }
      }
      try { window.localStorage.removeItem('pcw-account-panel-initialized'); }
      catch { /* Account deletion still succeeds if browser storage is unavailable. */ }
      setAccount(null);
      setEmail('');
      setPassword('');
      setDeletePassword('');
      setDeleteConfirmation('');
      setRemoteProgress(null);
      setRevision(0);
      setCloudState('guest');
      setBoardEntries([]);
      setBoardLoaded(false);
      setNotice('账号及云端资料已删除。本机游戏存档仍保留，可继续单机游玩。');
      lastSyncedJson.current = '';
    } catch (deleteError) {
      setSyncEnabled(previousSyncState);
      setError(deleteError instanceof ApiError && deleteError.code === 'invalid_credentials' ? '当前密码不正确，账号未删除。' : friendlyError(deleteError));
    } finally {
      setBusy(false);
    }
  }

  async function toggleLeaderboardPublic(value: boolean) {
    if (!account) return;
    setBusy(true);
    try {
      const updated = await updateAccountProfile({ leaderboardPublic: value });
      setAccount({ ...account, ...updated });
      setNotice(value ? '成绩展示已开启；排行榜只收录服务端验证过的正式对局。' : '成绩展示已关闭。');
    } catch (profileError) {
      setError(friendlyError(profileError));
    } finally {
      setBusy(false);
    }
  }

  async function loadBoard(mode = boardMode, challengeId = boardBuildChallenge) {
    setBoardBusy(true);
    try {
      setBoardEntries(await getLeaderboard(mode, mode === 'build' ? challengeId : undefined));
      setBoardLoaded(true);
    } catch (boardError) {
      setError(friendlyError(boardError));
    } finally {
      setBoardBusy(false);
    }
  }

  if (!open) return null;

  return (
    <div className="account-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="account-dialog" role="dialog" aria-modal="true" aria-labelledby="account-title">
        <header className="account-heading">
          <div><span className="eyebrow-line" /><span className="account-kicker">PLAYER PROFILE / SYNC</span><h2 id="account-title">账号与云存档</h2></div>
          <button className="account-close" onClick={onClose} aria-label="关闭账号面板">×</button>
        </header>

        {!account ? (
          <div className="account-login-layout">
            {notice && <p className="account-notice account-login-notice">{notice}</p>}
            {error && <p className="account-login-error" role="alert">{error}</p>}
            <div className="account-local-card">
              <span className="account-local-icon">▣</span>
              <strong>离线进度一直可用</strong>
              <p>战役、挑战与门诊记录保存在这台设备中。登录后可选择上传本机存档或恢复云端存档。</p>
              <small>区域 {progress.completedWorldMissionIds.length}/13 · 防线胜场 {progress.towerDefenseWins} · 密室通关 {progress.bootEscapeCompletions}</small>
              <div className="account-backup-actions">
                <button type="button" disabled={busy} onClick={exportLocalBackup}>导出本机存档</button>
                <label className={busy ? 'account-backup-import account-backup-disabled' : 'account-backup-import'}>恢复备份<input type="file" accept="application/json,.json" disabled={busy} onChange={(event) => void importLocalBackup(event)} /></label>
              </div>
            </div>
            {authView === 'credentials' ? <form className="account-form" onSubmit={submitCredentials}>
              <div className="account-mode-tabs">
                <button type="button" className={!registering ? 'account-tab-active' : ''} onClick={() => { setRegistering(false); setVerificationPending(false); setError(''); }}>登录</button>
                <button type="button" className={registering ? 'account-tab-active' : ''} onClick={() => { setRegistering(true); setVerificationPending(false); setError(''); }}>创建账号</button>
              </div>
              {registering && <label>游戏昵称<input value={nickname} onChange={(event) => setNickname(event.target.value)} minLength={2} maxLength={32} required autoComplete="nickname" /></label>}
              <label>邮箱<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} required autoComplete="email" /></label>
              <label>密码<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={registering ? 10 : 1} maxLength={128} required autoComplete={registering ? 'new-password' : 'current-password'} />{registering && <small>至少 10 位</small>}</label>
              <button className="primary-button account-submit" disabled={busy}>{busy ? '正在连接…' : registering ? '创建账号并继续' : '登录并读取云存档'} <span>→</span></button>
              {!registering && <div className="account-auth-links">
                <button type="button" onClick={() => { setAuthView('forgot'); setError(''); setNotice(''); }}>忘记密码？</button>
                {verificationPending && <button type="button" disabled={busy || !email} onClick={() => void resendVerification()}>{busy ? '正在发送…' : '重发验证邮件'}</button>}
              </div>}
              <p className="account-privacy-note">账号只用于跨设备进度与在线功能。密码使用加盐哈希保存，不会写入本机存档。</p>
            </form> : authView === 'forgot' ? <form className="account-form" onSubmit={submitResetRequest}>
              <div><span className="account-kicker">ACCOUNT RECOVERY</span><h3>找回账号密码</h3><p className="account-auth-explainer">输入注册邮箱。若账号已验证，系统会发送一次性重置链接。</p></div>
              <label>邮箱<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} required autoComplete="email" /></label>
              <button className="primary-button account-submit" disabled={busy}>{busy ? '正在发送…' : '发送重置链接'} <span>→</span></button>
              <button type="button" className="account-auth-back" onClick={() => { setAuthView('credentials'); setError(''); }}>返回登录</button>
            </form> : <form className="account-form" onSubmit={submitReset}>
              <div><span className="account-kicker">SET A NEW PASSWORD</span><h3>设置新密码</h3><p className="account-auth-explainer">新密码至少 10 位。重置后旧设备会自动退出。</p></div>
              <label>新密码<input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} minLength={10} maxLength={128} required autoComplete="new-password" /></label>
              <button className="primary-button account-submit" disabled={busy || !resetToken}>{busy ? '正在更新…' : '保存新密码'} <span>→</span></button>
              {!resetToken && <p className="account-error-box">重置链接无效或已失效，请重新申请。</p>}
            </form>}
          </div>
        ) : (
          <div className="account-auth-layout">
            <div className="account-profile-card">
              <span className="account-avatar">{account.nickname.slice(0, 1).toUpperCase()}</span>
              <div><strong>{account.nickname}</strong><span>{account.email}</span></div>
              <button className="account-logout" disabled={busy} onClick={logout}>退出</button>
              <label className="account-public-setting"><input type="checkbox" checked={account.leaderboardPublic} disabled={busy} onChange={(event) => void toggleLeaderboardPublic(event.target.checked)} /><span>允许昵称显示在公开排行榜</span></label>
            </div>
            <div className="account-cloud-card">
              <div className="account-cloud-top"><strong>云存档状态</strong><span className={'account-sync-state account-sync-' + cloudState}>{cloudState === 'loading' ? '读取中' : cloudState === 'choose' ? '待选择' : cloudState === 'syncing' ? '同步中' : cloudState === 'synced' ? '已同步' : cloudState === 'conflict' ? '版本冲突' : '连接失败'}</span></div>
              {notice && <p className="account-notice">{notice}</p>}
              {cloudState === 'choose' && (
                <div className="account-choice-layout">
                  <div className="account-save-summary"><span>本机游戏存档</span><strong>区域 {progress.completedWorldMissionIds.length}/13 · 防线胜场 {progress.towerDefenseWins}</strong><small>密室通关 {progress.bootEscapeCompletions} · 装机挑战 {progress.builderCompletedChallengeIds.length}</small><button type="button" onClick={() => exportProgressBackup(progress, 'local')}>下载本机备份</button></div>
                  {remoteProgress && <div className="account-save-summary account-save-cloud"><span>云端游戏存档 · 修订版 {revision}</span><strong>区域 {remoteProgress.completedWorldMissionIds.length}/13 · 防线胜场 {remoteProgress.towerDefenseWins}</strong><small>密室通关 {remoteProgress.bootEscapeCompletions} · 装机挑战 {remoteProgress.builderCompletedChallengeIds.length}</small><button type="button" onClick={() => exportProgressBackup(remoteProgress, 'cloud')}>下载云端备份</button></div>}
                  <div className="account-choice-actions">
                    <button className="primary-button" disabled={busy} onClick={() => void uploadLocal()}>{remoteProgress ? '用本机进度覆盖云端' : '上传本机进度'} <span>↑</span></button>
                    {remoteProgress && <button className="secondary-button" disabled={busy} onClick={restoreCloud}>恢复云端到本机 <span>↓</span></button>}
                  </div>
                  {remoteProgress && <small className="account-preserve-note">选择云端会替换本机进度；选择本机会覆盖云端。需要保留两份时，请先分别下载备份。</small>}
                </div>
              )}
              {cloudState === 'offline' && <div className="account-error-box">{error}{syncEnabled && <small>本机进度仍会保存；联网后会自动重试云端同步。</small>}<button onClick={() => syncEnabled ? setRetryNonce((value) => value + 1) : void inspectCloud(account)}>{syncEnabled ? '重试同步' : '重新读取'}</button></div>}
              {cloudState === 'conflict' && <section className="account-conflict-card" aria-label="云存档冲突处理">
                <strong>两台设备都保存了新进度</strong><p>{error || '为避免静默覆盖，请比较两份存档后明确选择一份。'}</p>
                <div className="account-conflict-copies">
                  <div className="account-save-summary"><span>本机副本</span><strong>区域 {progress.completedWorldMissionIds.length}/13 · 防线 {progress.towerDefenseWins} 胜</strong><small>密室 {progress.bootEscapeCompletions} · 装机 {progress.builderCompletedChallengeIds.length}</small><button type="button" onClick={() => exportProgressBackup(progress, 'local')}>下载本机备份</button></div>
                  {remoteProgress ? <div className="account-save-summary account-save-cloud"><span>最新云端副本 · 修订版 {revision}</span><strong>区域 {remoteProgress.completedWorldMissionIds.length}/13 · 防线 {remoteProgress.towerDefenseWins} 胜</strong><small>密室 {remoteProgress.bootEscapeCompletions} · 装机 {remoteProgress.builderCompletedChallengeIds.length}</small><button type="button" onClick={() => exportProgressBackup(remoteProgress, 'cloud')}>下载云端备份</button></div> : <div className="account-save-summary"><span>最新云端副本</span><strong>暂时无法读取</strong><small>重新读取后再选择；当前本机存档未更改。</small></div>}
                </div>
                <div className="account-conflict-actions"><button type="button" className="secondary-button" disabled={busy || !remoteProgress} onClick={() => void resolveCloudConflict('cloud')}>采用云端副本 <small>替换本机</small></button><button type="button" className="primary-button" disabled={busy} onClick={() => void resolveCloudConflict('local')}>采用本机副本 <small>覆盖云端</small></button></div>
                <button className="account-conflict-refresh" type="button" disabled={busy} onClick={() => void inspectCloud(account)}>刷新两份存档</button>
              </section>}
              {cloudState === 'synced' && <div className="account-sync-detail"><span>当前设备正在自动同步</span><small>云端修订版 {revision} · 不同设备同时修改时会暂停并要求重新选择</small><button className="secondary-button" disabled={busy} onClick={() => void uploadLocal()}>立即同步本机进度</button></div>}
              {cloudState === 'loading' && <p className="account-loading">正在检查账号和云端版本…</p>}
            </div>
            <div className="account-board-card">
              <div className="account-board-heading"><div><strong>正式排行榜</strong><small>只展示服务端验证过的竞技成绩</small></div><select value={boardMode} onChange={(event) => { setBoardMode(event.target.value); setBoardLoaded(false); }}><option value="precision">精准竞技</option><option value="build">装机挑战</option><option value="tower-defense">防线挑战</option><option value="adventure">冒险战役</option><option value="multiplayer">多人竞技</option></select></div>
              {boardMode === 'build' && <label className="account-build-board-filter"><span>挑战榜单</span><select value={boardBuildChallenge} onChange={(event) => { setBoardBuildChallenge(event.target.value); setBoardLoaded(false); }}><option value="BUILD-1080P-001">1080p 高帧率装机</option><option value="BUILD-VRAM-003">高纹理战区</option><option value="BUILD-CREATOR-002">4K 剪辑工作站</option></select></label>}
              {!boardLoaded ? <button className="secondary-button" disabled={boardBusy} onClick={() => void loadBoard()}>{boardBusy ? '正在读取…' : '读取排行榜'}</button> : boardEntries.length ? <ol className="account-board-list">{boardEntries.map((entry) => <li key={entry.rank}><span>#{entry.rank}</span><strong>{entry.nickname}</strong><b>{Number(entry.best_score).toFixed(0)}</b></li>)}</ol> : <p className="account-empty-board">{boardMode === 'build'
                ? '本赛季这道装机挑战还没有公开成绩。提交合格配置并允许公开昵称后，成绩会显示在这里。'
                : '本赛季还没有已验证成绩。完成并提交正式竞技对局后，成绩才会进入排行榜。'}</p>}
            </div>
            <div className="account-backup-card">
              <strong>本机存档备份</strong>
              <p>可下载可迁移的进度文件，或恢复任一受支持版本的备份。本机恢复不会自动覆盖云端。</p>
              <div className="account-backup-actions">
                <button type="button" disabled={busy} onClick={exportLocalBackup}>导出本机存档</button>
                <label className={busy ? 'account-backup-import account-backup-disabled' : 'account-backup-import'}>恢复备份<input type="file" accept="application/json,.json" disabled={busy} onChange={(event) => void importLocalBackup(event)} /></label>
              </div>
            </div>
            <details className="account-danger-zone">
              <summary>删除账号与云端资料</summary>
              <div>
                <p>此操作会永久删除账号、云存档、服务器进度和公开成绩，并退出所有设备。进行中的联机对局会作废，已完成回放保留匿名结果。此浏览器里的本机存档会保留，仍可继续单机游玩。</p>
                <label>当前账号密码<input type="password" value={deletePassword} onChange={(event) => setDeletePassword(event.target.value)} maxLength={128} autoComplete="current-password" /></label>
                <label>输入“删除 PC WORLD 账号”确认<input value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} autoComplete="off" /></label>
                <button type="button" className="account-delete-button" onClick={() => void removeAccount()} disabled={busy || !deletePassword || deleteConfirmation !== '删除 PC WORLD 账号'}>{busy ? '正在删除…' : '永久删除账号和云端数据'}</button>
              </div>
            </details>
          </div>
        )}

        {error && !['offline', 'conflict'].includes(cloudState) && <p className="account-inline-error" role="alert">{error}</p>}
        <footer className="account-footer"><span>本机存档保留在此浏览器；云端同步需要联网。</span><button onClick={onClose}>返回游戏</button></footer>
      </section>
    </div>
  );
}
