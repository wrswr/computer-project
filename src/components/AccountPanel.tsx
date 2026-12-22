import { useCallback, useEffect, useRef, useState } from 'react';
import { useDialogFocus } from './useDialogFocus';
import type { ChangeEvent, FormEvent } from 'react';
import {
  clearCloudSyncCheckpoint,
  getDamagedSaveSections,
  loadCloudSyncCheckpoint,
  normalizePlayerProgress,
  saveCloudSyncCheckpoint,
  type PlayerProgress,
} from '../storage/local-progress';
import {
  ApiError,
  DamagedCloudSaveError,
  getCloudSave,
  getCurrentAccount,
  getLeaderboard,
  getMyLeaderboardStanding,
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
  type LeaderboardEntry,
  type MyLeaderboardStanding,
} from '../storage/cloud-progress';
import { PublicReplayDialog } from './PublicReplayDialog';
import type { ImportedOnlineReplay } from '../game/public-match-replay';

type AccountPanelProps = {
  open: boolean;
  progress: PlayerProgress;
  progressReady: boolean;
  onlineReplays: ImportedOnlineReplay[];
  onSaveOnlineReplay: (replay: ImportedOnlineReplay) => Promise<void>;
  onClose: () => void;
  onRestore: (progress: PlayerProgress) => void;
};

type CloudState = 'guest' | 'loading' | 'choose' | 'syncing' | 'synced' | 'conflict' | 'offline' | 'version' | 'size' | 'damaged';
type AuthView = 'credentials' | 'forgot' | 'reset';
type ConflictIdDiff = { label: string; localOnly: string[]; cloudOnly: string[] };
type ConflictScoreDiff = { key: string; local: number; cloud: number };
const isTokenShapeValid = (token: string) => token.length >= 32 && token.length <= 128;
const isInvalidAuthLink = (error: unknown) => error instanceof ApiError && error.code === 'invalid_or_expired_token';
// Exported JSON is indented, so it can be larger than the compact cloud payload.
const MAX_LOCAL_BACKUP_BYTES = 32_000_000;
const friendlyError = (error: unknown) => {
  if (error instanceof ApiError) {
    if (error.status === 413) return '存档超过云端大小限制。已暂停同步，本机进度仍保留，请先下载备份。';
    if (error.code === 'cloud_save_newer_version') return '云端存档来自较新版本，请更新游戏后再同步。本机存档已保留。';
    if (error.code === 'cloud_save_schema_mismatch') return '存档版本信息不一致，已停止上传并保留本机进度。';
    if (error.code === 'cloud_save_damaged') return error.message;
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
const authChangeKey = 'pcw-auth-context-change';
function announceAuthChange() {
  try { window.localStorage.setItem(authChangeKey, `${Date.now()}:${Math.random()}`); } catch { /* Server context checks remain active. */ }
}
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
const isCloudVersionError = (error: unknown) => error instanceof ApiError &&
  ['cloud_save_newer_version', 'cloud_save_schema_mismatch'].includes(error.code);
const isCloudSizeError = (error: unknown) => error instanceof ApiError && error.status === 413;
const isCloudDamagedError = (error: unknown) => error instanceof ApiError && error.code === 'cloud_save_damaged';
const isAccountContextChanged = (error: unknown) => error instanceof ApiError && error.code === 'cloud_account_context_changed';
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return '{' + Object.keys(record).sort().map((key) => JSON.stringify(key) + ':' + stableJson(record[key])).join(',') + '}';
  }
  return JSON.stringify(value) ?? 'null';
}

function compareIdSets(label: string, localIds: string[], cloudIds: string[]): ConflictIdDiff {
  const local = new Set(Array.isArray(localIds) ? localIds.filter((id): id is string => typeof id === 'string') : []);
  const cloud = new Set(Array.isArray(cloudIds) ? cloudIds.filter((id): id is string => typeof id === 'string') : []);
  return {
    label,
    localOnly: [...local].filter((id) => !cloud.has(id)).sort(),
    cloudOnly: [...cloud].filter((id) => !local.has(id)).sort(),
  };
}

function bootEscapeRouteKeys(progress: PlayerProgress): string[] {
  const runs = Array.isArray(progress.bootEscapeRuns) ? progress.bootEscapeRuns : [];
  return [...new Set(runs.flatMap((run) => {
    if (!run || typeof run.scenarioId !== 'string' || typeof run.rulesVersion !== 'string') return [];
    return [`${run.scenarioId} · ${run.rulesVersion} · ${run.contentVersion ?? '内置内容'}`];
  }))];
}

function compareProgressCopies(local: PlayerProgress, cloud: PlayerProgress) {
  const completed = [
    compareIdSets('冒险区域', local.completedWorldMissionIds, cloud.completedWorldMissionIds),
    compareIdSets('装机挑战', local.builderCompletedChallengeIds, cloud.builderCompletedChallengeIds),
    compareIdSets('启动密室路线', bootEscapeRouteKeys(local), bootEscapeRouteKeys(cloud)),
    compareIdSets('已结案病例', local.completedCaseIds, cloud.completedCaseIds),
  ];
  const localScores = local.bestScores && typeof local.bestScores === 'object' ? local.bestScores : {};
  const cloudScores = cloud.bestScores && typeof cloud.bestScores === 'object' ? cloud.bestScores : {};
  const scoreKeys = new Set([...Object.keys(localScores), ...Object.keys(cloudScores)]);
  const comparableScores: ConflictScoreDiff[] = [];
  const localOnlyScores: Array<{ key: string; score: number }> = [];
  const cloudOnlyScores: Array<{ key: string; score: number }> = [];
  for (const key of [...scoreKeys].sort()) {
    const localHas = Object.prototype.hasOwnProperty.call(localScores, key) && Number.isFinite(localScores[key]);
    const cloudHas = Object.prototype.hasOwnProperty.call(cloudScores, key) && Number.isFinite(cloudScores[key]);
    if (localHas && cloudHas) comparableScores.push({ key, local: localScores[key], cloud: cloudScores[key] });
    else if (localHas) localOnlyScores.push({ key, score: localScores[key] });
    else if (cloudHas) cloudOnlyScores.push({ key, score: cloudScores[key] });
  }
  const aggregateBestScores = [
    { key: '硬件防线最佳分', local: local.towerDefenseBestScore, cloud: cloud.towerDefenseBestScore },
    { key: '启动密室最佳分', local: local.bootEscapeBestScore, cloud: cloud.bootEscapeBestScore },
  ].filter((item) => Number.isFinite(item.local) && Number.isFinite(item.cloud) && (item.local > 0 || item.cloud > 0));
  return { completed, comparableScores, localOnlyScores, cloudOnlyScores, aggregateBestScores };
}

export function AccountPanel({ open, progress, progressReady, onlineReplays, onSaveOnlineReplay, onClose, onRestore }: AccountPanelProps) {
  const dialogRef = useDialogFocus(open, onClose);
  const initialAuthParams = new URLSearchParams(window.location.search);
  const authLink = useRef({
    verificationToken: initialAuthParams.get('email_verify') ?? '',
    hasVerificationLink: initialAuthParams.has('email_verify'),
    hasResetLink: initialAuthParams.has('password_reset'),
    verificationRequest: null as Promise<AccountUser> | null,
    verificationHandled: false,
  });
  const recoveryInFlight = useRef(false);
  const [account, setAccount] = useState<AccountUser | null>(null);
  const accountIdRef = useRef<string | null>(null);
  const accountGeneration = useRef(0);
  const adoptAccount = useCallback((user: AccountUser | null) => {
    if (accountIdRef.current !== (user?.id ?? null)) accountGeneration.current += 1;
    accountIdRef.current = user?.id ?? null;
    setAccount(user);
  }, []);
  const isCurrentAccount = useCallback((id: string, generation: number) =>
    accountIdRef.current === id && accountGeneration.current === generation, []);
  const [cloudState, setCloudState] = useState<CloudState>('loading');
  const [remoteProgress, setRemoteProgress] = useState<PlayerProgress | null>(null);
  const [damagedCloudBackup, setDamagedCloudBackup] = useState<unknown>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [checkpointWarning, setCheckpointWarning] = useState<string | null>(null);
  const [notice, setNotice] = useState(() => {
    if (!initialAuthParams.has('password_reset')) return '';
    return isTokenShapeValid(initialAuthParams.get('password_reset') ?? '')
      ? '请设置新的账号密码。'
      : '重置链接格式无效，请输入邮箱重新申请。';
  });
  const [busy, setBusy] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [authView, setAuthView] = useState<AuthView>(() => initialAuthParams.has('password_reset')
    ? isTokenShapeValid(initialAuthParams.get('password_reset') ?? '') ? 'reset' : 'forgot'
    : 'credentials');
  const [resetRequested, setResetRequested] = useState(false);
  const [verificationPending, setVerificationPending] = useState(false);
  const [resetToken, setResetToken] = useState(() => {
    const token = initialAuthParams.get('password_reset') ?? '';
    return isTokenShapeValid(token) ? token : '';
  });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [nickname, setNickname] = useState('维修学徒');
  const [syncEnabled, setSyncEnabled] = useState(false);
  const [conflictRefreshing, setConflictRefreshing] = useState(false);
  const lastSyncedJson = useRef('');
  const syncInFlight = useRef(false);
  const retryAfterSync = useRef(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const localJson = stableJson(progress);
  const conflictDiff = remoteProgress ? compareProgressCopies(progress, remoteProgress) : null;
  const latestProgress = useRef(progress);
  const [boardMode, setBoardMode] = useState('precision');
  const [boardBuildChallenge, setBoardBuildChallenge] = useState('BUILD-1080P-001');
  const [boardChallenges, setBoardChallenges] = useState<Array<{ id: string; title: string }>>([]);
  const [boardEntries, setBoardEntries] = useState<LeaderboardEntry[]>([]);
  const [boardStanding, setBoardStanding] = useState<MyLeaderboardStanding | 'unavailable' | null>(null);
  const [boardLoaded, setBoardLoaded] = useState(false);
  const [boardBusy, setBoardBusy] = useState(false);
  const [publicReplayEntry, setPublicReplayEntry] = useState<LeaderboardEntry | null>(null);

  useEffect(() => { latestProgress.current = progress; }, [progress]);

  const handleDamagedCloud = useCallback((error: unknown, userId: string) => {
    if (!(error instanceof DamagedCloudSaveError)) return false;
    setDamagedCloudBackup(error.payload);
    setRemoteProgress(null);
    setSyncEnabled(false);
    setCloudSyncPreference(userId, false);
    setCloudState('damaged');
    setError(error.message);
    return true;
  }, []);

  useEffect(() => {
    if (!open || boardMode !== 'build') return;
    const controller = new AbortController();
    void import('../content/hardware').then(async ({ buildChallenges }) => {
      if (controller.signal.aborted) return;
      setBoardChallenges(buildChallenges.map(({ id, title }) => ({ id, title })));
      const { fetchLatestBuildChallenges } = await import('../storage/content-release');
      const published = await fetchLatestBuildChallenges(buildChallenges.map(({ id }) => id), controller.signal);
      if (!controller.signal.aborted && published) {
        setBoardChallenges(published.challenges.map(({ id, title }) => ({ id, title })));
      }
    }).catch(() => undefined);
    return () => controller.abort();
  }, [boardMode, open]);

  // A successful server commit remains successful if the local checkpoint
  // cannot be written. Keeping its revision avoids retrying a stale CAS.
  const rememberCloudCommit = useCallback(async (userId: string, committedRevision: number, committedProgress: PlayerProgress) => {
    try {
      await saveCloudSyncCheckpoint(userId, { revision: committedRevision, progress: committedProgress });
      setCheckpointWarning((current) => current === userId ? null : current);
    } catch {
      setCheckpointWarning(userId);
    }
  }, []);

  const refreshConflict = useCallback(async (userId: string, attempted?: PlayerProgress) => {
    const generation = accountGeneration.current;
    if (!isCurrentAccount(userId, generation)) return;
    try {
      const latest = await getCloudSave(userId);
      if (!isCurrentAccount(userId, generation)) return;
      setRemoteProgress(latest?.progress ?? null);
      setRevision(latest?.revision ?? 0);
      if (latest && attempted && stableJson(latest.progress) === stableJson(attempted)) {
        await rememberCloudCommit(userId, latest.revision, latest.progress);
        if (!isCurrentAccount(userId, generation)) return;
        lastSyncedJson.current = stableJson(attempted);
        setSyncEnabled(true);
        setCloudSyncPreference(userId, true);
        setActiveSyncAccount(userId);
        setCloudState('synced');
        setError('');
        setNotice('云端已保存相同进度，已恢复同步。');
        return;
      }
    } catch (error) {
      if (!isCurrentAccount(userId, generation)) return;
      if (handleDamagedCloud(error, userId)) return;
      setRemoteProgress(null);
      setError(friendlyError(error));
      if (isCloudVersionError(error) || isAccountContextChanged(error)) {
        setSyncEnabled(false);
        setCloudSyncPreference(userId, false);
        setCloudState(isCloudVersionError(error) ? 'version' : 'offline');
      }
    }
  }, [handleDamagedCloud, isCurrentAccount, rememberCloudCommit]);

  const inspectCloud = useCallback(async (user: AccountUser) => {
    const generation = accountGeneration.current;
    if (!isCurrentAccount(user.id, generation)) return;
    setCloudState('loading');
    setError('');
    try {
      const [save, checkpoint] = await Promise.all([
        getCloudSave(user.id),
        loadCloudSyncCheckpoint(user.id),
      ]);
      if (!isCurrentAccount(user.id, generation)) return;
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
        if (localChanged && remoteChanged && (!save || stableJson(save.progress) !== localSnapshot)) {
          setSyncEnabled(false);
          setCloudState('conflict');
          setError('本机与云端都在上次同步后发生了变化；请选择一份，并可先下载两份备份。');
          setNotice('检测到两个独立更新，未覆盖任一存档。');
          return;
        }
        if (localChanged && !remoteChanged) {
          if (syncInFlight.current) {
            setSyncEnabled(false);
            setCloudState('choose');
            setNotice('上一笔同步仍在结束，请重新读取云档后选择。');
            return;
          }
          syncInFlight.current = true;
          setSyncEnabled(true);
          setCloudState('syncing');
          try {
            const uploaded = await putCloudSave(user.id, local, save?.revision ?? 0);
            if (!isCurrentAccount(user.id, generation)) return;
            await rememberCloudCommit(user.id, uploaded.revision, local);
            if (!isCurrentAccount(user.id, generation)) return;
            setRevision(uploaded.revision);
            setRemoteProgress(local);
            lastSyncedJson.current = localSnapshot;
            setCloudState('synced');
            setNotice('已续传这台设备尚未同步的进度。');
          } catch (syncError) {
            if (!isCurrentAccount(user.id, generation)) return;
            const conflict = syncError instanceof ApiError && syncError.status === 409 && !isAccountContextChanged(syncError);
            if (conflict) setConflictRefreshing(true);
            if (isAccountContextChanged(syncError) || isCloudVersionError(syncError) || isCloudSizeError(syncError)) {
              setSyncEnabled(false);
              setCloudSyncPreference(user.id, false);
            }
            setCloudState(isCloudSizeError(syncError) ? 'size' : isCloudVersionError(syncError) ? 'version' : conflict ? 'conflict' : 'offline');
            setError(conflict ? '云端在续传期间又有更新；两份存档均保留，请重新选择。' : friendlyError(syncError));
            if (conflict) await refreshConflict(user.id, local);
          } finally {
            syncInFlight.current = false;
            setConflictRefreshing(false);
          }
          return;
        }
        if (!localChanged && remoteChanged) {
          setSyncEnabled(false);
          setCloudState('choose');
          setNotice('另一台设备有新进度；请选择先下载云端备份，或保留本机。');
          return;
        }
        if (save) await rememberCloudCommit(user.id, save.revision, save.progress);
        if (!isCurrentAccount(user.id, generation)) return;
        lastSyncedJson.current = localSnapshot;
        setSyncEnabled(true);
        setCloudState('synced');
        setNotice('已恢复此账号的自动同步；本机与云端进度一致。');
      } else if (optedIn && activeDeviceAccount && save && stableJson(save.progress) === localSnapshot) {
        await rememberCloudCommit(user.id, save.revision, save.progress);
        if (!isCurrentAccount(user.id, generation)) return;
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
      if (!isCurrentAccount(user.id, generation)) return;
      if (handleDamagedCloud(loadError, user.id)) return;
      setCloudState(isCloudVersionError(loadError) ? 'version' : 'offline');
      if (isAccountContextChanged(loadError) || isCloudVersionError(loadError) || isCloudDamagedError(loadError)) {
        setSyncEnabled(false);
        setCloudSyncPreference(user.id, false);
      }
      setError(friendlyError(loadError));
    }
  }, [handleDamagedCloud, isCurrentAccount, refreshConflict, rememberCloudCommit]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const link = authLink.current;
    if (params.has('email_verify') || params.has('password_reset')) {
      params.delete('email_verify');
      params.delete('password_reset');
      const query = params.toString();
      window.history.replaceState(window.history.state, '', window.location.pathname + (query ? '?' + query : '') + window.location.hash);
    }
    if (!progressReady) return;
    let active = true;
    const generation = accountGeneration.current;
    if (link.hasVerificationLink && !link.verificationHandled) {
      if (!link.verificationRequest && isTokenShapeValid(link.verificationToken)) {
        link.verificationRequest = confirmAccountEmail(link.verificationToken);
      }
      link.verificationToken = '';
      if (link.verificationRequest) {
        link.verificationRequest
          .then(async (user) => {
            if (!active || accountGeneration.current !== generation) return;
            link.verificationHandled = true;
            link.verificationRequest = null;
            adoptAccount(user);
            announceAuthChange();
            setNotice('邮箱验证成功，账号已登录。');
            await inspectCloud(user);
          })
          .catch((tokenError) => {
            if (!active || accountGeneration.current !== generation) return;
            link.verificationHandled = true;
            link.verificationRequest = null;
            setAuthView('credentials');
            setCloudState('guest');
            setVerificationPending(true);
            setError(isInvalidAuthLink(tokenError)
              ? '验证链接无效、过期或已使用。请尝试登录；如仍需验证，可填写邮箱后重发。'
              : friendlyError(tokenError) + ' 请尝试登录，或重新申请验证邮件。');
          });
      } else {
        link.verificationHandled = true;
        setAuthView('credentials');
        setCloudState('guest');
        setVerificationPending(true);
        setError('验证链接格式无效。请填写邮箱后重新申请验证邮件。');
      }
      return () => { active = false; };
    }
    if (link.hasResetLink && !link.hasVerificationLink) {
      setCloudState('guest');
      return () => { active = false; };
    }
    getCurrentAccount()
      .then(async (user) => {
        if (!active || accountGeneration.current !== generation) return;
        adoptAccount(user);
        if (user) await inspectCloud(user);
        else setCloudState('guest');
      })
      .catch((loadError) => {
        if (!active || accountGeneration.current !== generation) return;
        setCloudState('offline');
        setError(friendlyError(loadError));
      });
    return () => { active = false; };
  }, [adoptAccount, inspectCloud, progressReady]);

  useEffect(() => {
    const onAuthChange = (event: StorageEvent) => {
      if (event.key !== authChangeKey) return;
      accountGeneration.current += 1;
      adoptAccount(null);
      setSyncEnabled(false);
      setRemoteProgress(null);
      setRevision(0);
      lastSyncedJson.current = '';
      setCloudState('loading');
      const generation = accountGeneration.current;
      getCurrentAccount().then(async user => {
        if (accountGeneration.current !== generation) return;
        adoptAccount(user);
        if (user) await inspectCloud(user);
        else setCloudState('guest');
      }).catch(loadError => {
        if (accountGeneration.current !== generation) return;
        setCloudState('offline');
        setError(friendlyError(loadError));
      });
    };
    window.addEventListener('storage', onAuthChange);
    return () => window.removeEventListener('storage', onAuthChange);
  }, [adoptAccount, inspectCloud]);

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
        const generation = accountGeneration.current;
        getCurrentAccount()
          .then(async (user) => {
            if (accountGeneration.current !== generation) return;
            adoptAccount(user);
            if (user) await inspectCloud(user);
            else setCloudState('guest');
          })
          .catch((loadError) => {
            if (accountGeneration.current !== generation) return;
            setCloudState('offline');
            setError(friendlyError(loadError));
          });
      }
    };
    window.addEventListener('online', retryWhenOnline);
    return () => window.removeEventListener('online', retryWhenOnline);
  }, [account, adoptAccount, cloudState, inspectCloud, syncEnabled]);

  useEffect(() => {
    if (!account || !syncEnabled || cloudState === 'conflict') return;
    if (localJson === lastSyncedJson.current) return;
    const timer = window.setTimeout(() => {
      const generation = accountGeneration.current;
      if (!isCurrentAccount(account.id, generation)) return;
      if (syncInFlight.current) {
        retryAfterSync.current = true;
        return;
      }
      syncInFlight.current = true;
      setCloudState('syncing');
      putCloudSave(account.id, progress, revision)
        .then(async (save) => {
          if (!isCurrentAccount(account.id, generation)) return;
          await rememberCloudCommit(account.id, save.revision, progress);
          if (!isCurrentAccount(account.id, generation)) return;
          lastSyncedJson.current = localJson;
          setRevision(save.revision);
          setRemoteProgress(progress);
          setCloudState('synced');
          setError('');
        })
        .catch(async (saveError) => {
          if (!isCurrentAccount(account.id, generation)) return;
          const conflict = saveError instanceof ApiError && saveError.status === 409 && !isAccountContextChanged(saveError);
          if (conflict) setConflictRefreshing(true);
          if (isAccountContextChanged(saveError) || isCloudVersionError(saveError) || isCloudSizeError(saveError)) {
            setSyncEnabled(false);
            setCloudSyncPreference(account.id, false);
          }
          setCloudState(isCloudSizeError(saveError) ? 'size' : isCloudVersionError(saveError) ? 'version' : conflict ? 'conflict' : 'offline');
          setError(friendlyError(saveError));
          if (conflict) await refreshConflict(account.id, progress);
        })
        .finally(() => {
          syncInFlight.current = false;
          if (isCurrentAccount(account.id, generation)) setConflictRefreshing(false);
          if (retryAfterSync.current) {
            retryAfterSync.current = false;
            setRetryNonce((value) => value + 1);
          }
        });
    }, 650);
    return () => window.clearTimeout(timer);
  }, [account, cloudState, isCurrentAccount, localJson, progress, refreshConflict, rememberCloudCommit, retryNonce, revision, syncEnabled]);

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
      adoptAccount(user);
      announceAuthChange();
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
    if (recoveryInFlight.current) return;
    recoveryInFlight.current = true;
    setBusy(true);
    setError('');
    try {
      await resendVerificationEmail(email);
      setNotice('如果这个邮箱需要验证，新的验证链接已发送。请检查收件箱。');
    } catch (resendError) {
      setError(friendlyError(resendError));
    } finally {
      recoveryInFlight.current = false;
      setBusy(false);
    }
  }

  async function submitResetRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (recoveryInFlight.current || resetRequested) return;
    recoveryInFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await requestPasswordReset(email);
      setResetRequested(true);
      setNotice('如果该邮箱对应已验证账号，系统将发送一次性重置链接。请检查收件箱和垃圾邮件。');
    } catch (requestError) {
      setError(friendlyError(requestError));
    } finally {
      recoveryInFlight.current = false;
      setBusy(false);
    }
  }

  function returnToResetRequest() {
    setResetToken('');
    setNewPassword('');
    authLink.current.hasResetLink = false;
    setAuthView('forgot');
    setResetRequested(false);
    setNotice('请填写邮箱申请新的重置链接。');
    setError('');
  }

  async function submitReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (recoveryInFlight.current) return;
    if (!isTokenShapeValid(resetToken)) {
      returnToResetRequest();
      return;
    }
    recoveryInFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await completePasswordReset(resetToken, newPassword);
      setResetToken('');
      setNewPassword('');
      authLink.current.hasResetLink = false;
      setAuthView('credentials');
      setRegistering(false);
      setNotice('密码已重置。所有旧设备会话已退出，请使用新密码登录。');
      setError('');
    } catch (resetError) {
      if (isInvalidAuthLink(resetError)) {
        returnToResetRequest();
        setError('此链接已失效、已使用或无效。请申请新的重置链接。');
      } else {
        setError(friendlyError(resetError));
      }
    } finally {
      recoveryInFlight.current = false;
      setBusy(false);
    }
  }

  async function uploadLocal() {
    if (!account || syncInFlight.current) return;
    const generation = accountGeneration.current;
    syncInFlight.current = true;
    setBusy(true);
    setCloudState('syncing');
    setError('');
    try {
      const save = await putCloudSave(account.id, progress, revision);
      if (!isCurrentAccount(account.id, generation)) return;
      await rememberCloudCommit(account.id, save.revision, progress);
      if (!isCurrentAccount(account.id, generation)) return;
      setRevision(save.revision);
      lastSyncedJson.current = stableJson(progress);
      setRemoteProgress(progress);
      setSyncEnabled(true);
      setCloudSyncPreference(account.id, true);
      setActiveSyncAccount(account.id);
      setCloudState('synced');
      setNotice('本机游戏进度已上传。之后的战役与挑战记录会自动同步，并用版本号保护不同设备的更新。');
    } catch (uploadError) {
      if (!isCurrentAccount(account.id, generation)) return;
      const conflict = uploadError instanceof ApiError && uploadError.status === 409 && !isAccountContextChanged(uploadError);
      if (isAccountContextChanged(uploadError) || isCloudVersionError(uploadError) || isCloudSizeError(uploadError)) {
        setSyncEnabled(false);
        setCloudSyncPreference(account.id, false);
      }
      setCloudState(isCloudSizeError(uploadError) ? 'size' : isCloudVersionError(uploadError) ? 'version' : conflict ? 'conflict' : 'offline');
      setError(friendlyError(uploadError));
      if (conflict) await refreshConflict(account.id, progress);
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

  function exportProgressBackup(value: unknown, label: string) {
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
      if (file.size > MAX_LOCAL_BACKUP_BYTES) throw new Error('备份文件超过 32 MB，无法导入。');
      const original: unknown = JSON.parse(await file.text());
      const normalized = normalizePlayerProgress(original);
      if (!normalized) throw new Error('备份格式或版本不受支持，本机存档没有更改。');
      const damaged = getDamagedSaveSections(original, normalized);
      if (damaged.length) throw new Error('备份中的' + damaged.join('、') + '无法验证，本机存档没有更改。');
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
    const generation = accountGeneration.current;
    try {
      await saveCloudSyncCheckpoint(account.id, { revision, progress: remoteProgress });
    } catch (checkpointError) {
      if (!isCurrentAccount(account.id, generation)) return;
      setError(friendlyError(checkpointError));
      return;
    }
    if (!isCurrentAccount(account.id, generation)) return;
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
    const generation = accountGeneration.current;
    syncInFlight.current = true;
    setBusy(true);
    setCloudState('syncing');
    setError('');
    setNotice(source === 'local' ? '正在用本机副本写入修订版…' : '正在读取最新云端版本…');
    try {
      if (source === 'cloud') {
        const latest = await getCloudSave(account.id);
        if (!isCurrentAccount(account.id, generation)) return;
        setRemoteProgress(latest?.progress ?? null);
        setRevision(latest?.revision ?? 0);
        if (!latest) {
          setCloudState('choose');
          setSyncEnabled(false);
          setNotice('云端存档已不存在。本机存档仍保留，请重新选择上传。');
          return;
        }
        await saveCloudSyncCheckpoint(account.id, { revision: latest.revision, progress: latest.progress });
        if (!isCurrentAccount(account.id, generation)) return;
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
      if (!isCurrentAccount(account.id, generation)) return;
      await rememberCloudCommit(account.id, save.revision, progress);
      if (!isCurrentAccount(account.id, generation)) return;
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
      if (!isCurrentAccount(account.id, generation)) return;
      if (handleDamagedCloud(resolutionError, account.id)) return;
      const conflict = resolutionError instanceof ApiError && resolutionError.status === 409 && !isAccountContextChanged(resolutionError);
      if (isAccountContextChanged(resolutionError) || isCloudVersionError(resolutionError) || isCloudSizeError(resolutionError)) {
        setSyncEnabled(false);
        setCloudSyncPreference(account.id, false);
      }
      setCloudState(isCloudSizeError(resolutionError) ? 'size' : isCloudVersionError(resolutionError) ? 'version' : conflict ? 'conflict' : 'offline');
      setError(friendlyError(resolutionError));
      if (conflict) await refreshConflict(account.id, progress);
    } finally {
      syncInFlight.current = false;
      setBusy(false);
    }
  }

  async function logout() {
    const previousAccount = account;
    accountGeneration.current += 1;
    const generation = accountGeneration.current;
    accountIdRef.current = null;
    setSyncEnabled(false);
    setBusy(true);
    try {
      await logoutAccount();
      announceAuthChange();
      if (accountGeneration.current !== generation) return;
      if (account) {
        setCloudSyncPreference(account.id, false);
        clearActiveSyncAccount(account.id);
      }
      adoptAccount(null);
      setRegistering(false);
      setVerificationPending(false);
      setEmail('');
      setPassword('');
      setError('');
      setSyncEnabled(false);
      setRemoteProgress(null);
      setCloudState('guest');
      setNotice('已退出账号。本机存档仍保留。');
    } catch (logoutError) {
      if (accountGeneration.current !== generation) return;
      if (previousAccount && accountIdRef.current === null) {
        adoptAccount(previousAccount);
        await inspectCloud(previousAccount);
      }
      setError(friendlyError(logoutError));
    } finally {
      setBusy(false);
    }
  }

  async function removeAccount() {
    if (!account || deleteConfirmation !== '删除 PC WORLD 账号' || !deletePassword || busy) return;
    const previousSyncState = syncEnabled;
    accountGeneration.current += 1;
    const generation = accountGeneration.current;
    accountIdRef.current = null;
    setSyncEnabled(false);
    setBusy(true);
    setError('');
    try {
      await deletePlayerAccount(deletePassword);
      announceAuthChange();
      if (accountGeneration.current !== generation) return;
      if (account) {
        setCloudSyncPreference(account.id, false);
        clearActiveSyncAccount(account.id);
        try { await clearCloudSyncCheckpoint(account.id); }
        catch { /* The server account is already deleted; stale local sync metadata is harmless. */ }
      }
      try { window.localStorage.removeItem('pcw-account-panel-initialized'); }
      catch { /* Account deletion still succeeds if browser storage is unavailable. */ }
      adoptAccount(null);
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
      if (accountGeneration.current !== generation) return;
      if (account && accountIdRef.current === null) adoptAccount(account);
      setSyncEnabled(previousSyncState);
      setError(deleteError instanceof ApiError && deleteError.code === 'invalid_credentials' ? '当前密码不正确，账号未删除。' : friendlyError(deleteError));
    } finally {
      setBusy(false);
    }
  }

  async function toggleLeaderboardPublic(value: boolean) {
    if (!account) return;
    const generation = accountGeneration.current;
    setBusy(true);
    try {
      const updated = await updateAccountProfile({ leaderboardPublic: value });
      if (!isCurrentAccount(account.id, generation) || updated.id !== account.id) return;
      adoptAccount({ ...account, ...updated });
      setNotice(value ? '成绩展示已开启；排行榜只收录服务端验证过的正式对局。' : '成绩展示已关闭。');
    } catch (profileError) {
      if (!isCurrentAccount(account.id, generation)) return;
      setError(friendlyError(profileError));
    } finally {
      setBusy(false);
    }
  }

  async function loadBoard(mode = boardMode, challengeId = boardBuildChallenge) {
    setBoardBusy(true);
    setBoardStanding(null);
    try {
      const selectedChallenge = mode === 'build' ? challengeId : undefined;
      const [entries, standing] = await Promise.all([
        getLeaderboard(mode, selectedChallenge),
        getMyLeaderboardStanding(mode, selectedChallenge).catch(() => 'unavailable' as const),
      ]);
      setBoardEntries(entries);
      setBoardStanding(standing);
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
      <section ref={dialogRef} tabIndex={-1} className="account-dialog" role="dialog" aria-modal="true" aria-labelledby="account-title">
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
                <button type="button" disabled={busy} onClick={() => { setAuthView('forgot'); setResetRequested(false); setError(''); setNotice(''); }}>忘记密码？</button>
                {verificationPending && <button type="button" disabled={busy || !email} onClick={() => void resendVerification()}>{busy ? '正在发送…' : '重发验证邮件'}</button>}
              </div>}
              <p className="account-privacy-note">账号只用于跨设备进度与在线功能。密码使用加盐哈希保存，不会写入本机存档。</p>
            </form> : authView === 'forgot' ? <form className="account-form" onSubmit={submitResetRequest}>
              <div><span className="account-kicker">ACCOUNT RECOVERY</span><h3>找回账号密码</h3><p className="account-auth-explainer">输入注册邮箱。若账号已验证，系统会发送一次性重置链接。</p></div>
              <label>邮箱<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} required readOnly={resetRequested} autoComplete="email" /></label>
              {resetRequested
                ? <button type="button" className="account-auth-back" onClick={() => { setResetRequested(false); setNotice(''); }}>重新填写或申请</button>
                : <button className="primary-button account-submit" disabled={busy}>{busy ? '正在发送…' : '发送重置链接'} <span>→</span></button>}
              <button type="button" className="account-auth-back" disabled={busy} onClick={() => { setAuthView('credentials'); setError(''); setNotice(''); }}>返回登录</button>
            </form> : <form className="account-form" onSubmit={submitReset}>
              <div><span className="account-kicker">SET A NEW PASSWORD</span><h3>设置新密码</h3><p className="account-auth-explainer">新密码至少 10 位。重置后旧设备会自动退出。</p></div>
              <label>新密码<input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} minLength={10} maxLength={128} required autoComplete="new-password" /></label>
              <button className="primary-button account-submit" disabled={busy || !resetToken}>{busy ? '正在更新…' : '保存新密码'} <span>→</span></button>
              <button type="button" className="account-auth-back" disabled={busy} onClick={returnToResetRequest}>重新申请重置链接</button>
              <button type="button" className="account-auth-back" disabled={busy} onClick={() => {
                setResetToken(''); setNewPassword(''); authLink.current.hasResetLink = false;
                setAuthView('credentials'); setNotice(''); setError('');
              }}>返回登录</button>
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
              <div className="account-cloud-top"><strong>云存档状态</strong><span className={'account-sync-state account-sync-' + cloudState}>{cloudState === 'loading' ? '读取中' : cloudState === 'choose' ? '待选择' : cloudState === 'syncing' ? '同步中' : cloudState === 'synced' ? '已同步' : cloudState === 'conflict' ? '版本冲突' : cloudState === 'version' ? '版本不兼容' : cloudState === 'size' ? '存档过大' : cloudState === 'damaged' ? '存档需要检查' : '连接失败'}</span></div>
              {notice && <p className="account-notice">{notice}</p>}
              {checkpointWarning === account.id && cloudState === 'synced' && remoteProgress && <div className="account-error-box" role="status">
                云端已保存，本机同步检查点暂未写入。下次打开时可能需要重新确认存档。
                <button type="button" onClick={() => void rememberCloudCommit(account.id, revision, remoteProgress)}>重试保存检查点</button>
              </div>}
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
              {cloudState === 'version' && <div className="account-error-box" role="alert">{error}<small>已暂停自动同步，本机和云端存档均保留。</small><button type="button" onClick={() => exportProgressBackup(progress, 'local')}>下载本机备份</button><button type="button" onClick={() => void inspectCloud(account)}>更新后重新读取</button></div>}
              {cloudState === 'damaged' && <div className="account-error-box" role="alert">{error}
                <small>自动同步已暂停。可下载两份原始备份，云端不会被覆盖。</small>
                <button type="button" onClick={() => exportProgressBackup(progress, 'local')}>下载本机备份</button>
                <button type="button" onClick={() => exportProgressBackup(damagedCloudBackup, 'cloud-original')}>下载云端原始备份</button>
                <button type="button" onClick={() => void inspectCloud(account)}>重新读取</button>
              </div>}
              {cloudState === 'size' && <div className="account-error-box" role="alert">{error}<small>云端原有存档保持不变。</small><button type="button" onClick={() => exportProgressBackup(progress, 'local')}>下载本机备份</button><button type="button" onClick={() => void uploadLocal()}>重试上传</button></div>}
              {cloudState === 'offline' && <div className="account-error-box">{error}{syncEnabled && <small>本机进度仍会保存；联网后会自动重试云端同步。</small>}<button onClick={() => syncEnabled ? setRetryNonce((value) => value + 1) : void inspectCloud(account)}>{syncEnabled ? '重试同步' : '重新读取'}</button></div>}
              {cloudState === 'conflict' && <section className="account-conflict-card" aria-label="云存档冲突处理">
                <strong>两台设备都保存了新进度</strong><p>{error || '为避免静默覆盖，请比较两份存档后明确选择一份。'}</p>
                <div className="account-conflict-copies">
                  <div className="account-save-summary"><span>本机副本</span><strong>区域 {progress.completedWorldMissionIds.length}/13 · 防线 {progress.towerDefenseWins} 胜</strong><small>密室 {progress.bootEscapeCompletions} · 装机 {progress.builderCompletedChallengeIds.length}</small><button type="button" onClick={() => exportProgressBackup(progress, 'local')}>下载本机备份</button></div>
                  {remoteProgress ? <div className="account-save-summary account-save-cloud"><span>最新云端副本 · 修订版 {revision}</span><strong>区域 {remoteProgress.completedWorldMissionIds.length}/13 · 防线 {remoteProgress.towerDefenseWins} 胜</strong><small>密室 {remoteProgress.bootEscapeCompletions} · 装机 {remoteProgress.builderCompletedChallengeIds.length}</small><button type="button" onClick={() => exportProgressBackup(remoteProgress, 'cloud')}>下载云端备份</button></div> : <div className="account-save-summary"><span>最新云端副本</span><strong>暂时无法读取</strong><small>重新读取后再选择；当前本机存档未更改。</small></div>}
                </div>
                {remoteProgress && conflictDiff && <div className="account-conflict-diff" aria-label="本机与云端存档差异">
                  <strong>逐项差异</strong>
                  <p>这里只列明确不同的记录，不把总数当作可互相抵消的进度。</p>
                  {conflictDiff.completed.map((group) => <section key={group.label} className="account-conflict-diff-group">
                    <h4>{group.label}</h4>
                    {group.localOnly.length === 0 && group.cloudOnly.length === 0
                      ? <small>两份记录一致</small>
                      : <div className="account-conflict-diff-columns">
                        <div><span>本机独有 · {group.localOnly.length}</span>{group.localOnly.length ? <ul>{group.localOnly.map((id) => <li key={id}><code>{id}</code></li>)}</ul> : <small>无</small>}</div>
                        <div><span>云端独有 · {group.cloudOnly.length}</span>{group.cloudOnly.length ? <ul>{group.cloudOnly.map((id) => <li key={id}><code>{id}</code></li>)}</ul> : <small>无</small>}</div>
                      </div>}
                  </section>)}
                  <section className="account-conflict-diff-group">
                    <h4>可比最佳成绩</h4>
                    <small>仅比较同一记录键或同一模式的分数；不同病例/模式不横向排名。</small>
                    {conflictDiff.comparableScores.length || conflictDiff.aggregateBestScores.length ? <ul className="account-conflict-score-list">
                      {conflictDiff.comparableScores.map(({ key, local, cloud }) => <li key={'record:' + key}><code>{key}</code><span>本机 {local} 分 · 云端 {cloud} 分</span></li>)}
                      {conflictDiff.aggregateBestScores.map(({ key, local, cloud }) => <li key={'mode:' + key}><code>{key}</code><span>本机 {local} 分 · 云端 {cloud} 分</span></li>)}
                    </ul> : <p className="account-conflict-diff-empty">暂无可可靠对比的共同最佳成绩。只有一份存在的成绩会保留在下方独有记录中。</p>}
                    {(conflictDiff.localOnlyScores.length > 0 || conflictDiff.cloudOnlyScores.length > 0) && <div className="account-conflict-score-unique">
                      {conflictDiff.localOnlyScores.length > 0 && <p><b>本机独有成绩</b> · {conflictDiff.localOnlyScores.map(({ key, score }) => `${key} ${score}分`).join('、')}</p>}
                      {conflictDiff.cloudOnlyScores.length > 0 && <p><b>云端独有成绩</b> · {conflictDiff.cloudOnlyScores.map(({ key, score }) => `${key} ${score}分`).join('、')}</p>}
                    </div>}
                  </section>
                  <p className="account-conflict-backup-hint">确认前可分别下载两份备份。采用云端会替换本机；采用本机会覆盖云端。</p>
                </div>}
                {conflictRefreshing && <p role="status">正在刷新冲突副本，请稍候。</p>}
                <div className="account-conflict-actions"><button type="button" className="secondary-button" disabled={busy || conflictRefreshing || !remoteProgress} onClick={() => void resolveCloudConflict('cloud')}>采用云端副本 <small>替换本机</small></button><button type="button" className="primary-button" disabled={busy || conflictRefreshing} onClick={() => void resolveCloudConflict('local')}>采用本机副本 <small>覆盖云端</small></button></div>
                <button className="account-conflict-refresh" type="button" disabled={busy || conflictRefreshing} onClick={() => void inspectCloud(account)}>刷新两份存档</button>
              </section>}
              {cloudState === 'synced' && <div className="account-sync-detail"><span>当前设备正在自动同步</span><small>云端修订版 {revision} · 不同设备同时修改时会暂停并要求重新选择</small><button className="secondary-button" disabled={busy} onClick={() => void uploadLocal()}>立即同步本机进度</button></div>}
              {cloudState === 'loading' && <p className="account-loading">正在检查账号和云端版本…</p>}
            </div>
            <div className="account-board-card">
              <div className="account-board-heading"><div><strong>正式排行榜</strong><small>只展示服务端验证过的竞技成绩</small></div><select aria-label="排行榜类型" disabled={boardBusy} value={boardMode} onChange={(event) => { setBoardMode(event.target.value); setBoardLoaded(false); }}><option value="precision">精准竞技</option><option value="build">装机挑战</option><option value="tower-defense">防线挑战</option><option value="adventure">冒险战役</option><option value="multiplayer">多人竞技</option></select></div>
              {boardMode === 'build' && <label className="account-build-board-filter"><span>挑战榜单</span><select disabled={boardBusy || boardChallenges.length === 0} value={boardBuildChallenge} onChange={(event) => { setBoardBuildChallenge(event.target.value); setBoardLoaded(false); }}>{boardChallenges.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}</select></label>}
              {!boardLoaded ? <button className="secondary-button" disabled={boardBusy || (boardMode === 'build' && boardChallenges.length === 0)} onClick={() => void loadBoard()}>{boardBusy ? '正在读取…' : '读取排行榜'}</button> : boardEntries.length ? <ol className="account-board-list">{boardEntries.map((entry) => <li key={entry.rank}><span>#{entry.rank}</span><strong>{entry.nickname}</strong><b>{Number(entry.best_score).toFixed(0)}</b>{entry.replay_id && <button type="button" className="account-replay-button" aria-label={`回放${entry.nickname}的第${entry.rank}名战报`} onClick={() => setPublicReplayEntry(entry)}>回放</button>}</li>)}</ol> : <p className="account-empty-board">{boardMode === 'build'
                ? '本赛季这道装机挑战还没有公开成绩。提交合格配置并允许公开昵称后，成绩会显示在这里。'
                : '本赛季还没有已验证成绩。完成并提交正式竞技对局后，成绩才会进入排行榜。'}</p>}
              {boardLoaded && boardStanding && <p className="account-empty-board" role="status">{boardStanding === 'unavailable'
                ? '个人名次暂时无法读取，请稍后重试。'
                : !boardStanding.public ? '开启公开昵称后，可在公开榜查看个人名次。'
                  : boardStanding.rank === null ? '本赛季尚无此榜单的已验证成绩。'
                    : `本赛季个人第 ${boardStanding.rank} 名 · ${boardStanding.bestScore} 分 · 共 ${boardStanding.totalPlayers} 人`}</p>}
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

        {error && !['offline', 'conflict', 'version', 'size'].includes(cloudState) && <p className="account-inline-error" role="alert">{error}</p>}
        <footer className="account-footer"><span>本机存档保留在此浏览器；云端同步需要联网。</span><button onClick={onClose}>返回游戏</button></footer>
      </section>
      {publicReplayEntry?.replay_id && <PublicReplayDialog
        matchId={publicReplayEntry.replay_id}
        mode={publicReplayEntry.mode ?? boardMode}
        nickname={publicReplayEntry.nickname}
        rank={publicReplayEntry.rank}
        score={Number(publicReplayEntry.best_score)}
        alreadyImported={onlineReplays.some(({ matchId }) => matchId === publicReplayEntry.replay_id)}
        onSaveReplay={onSaveOnlineReplay}
        onClose={() => setPublicReplayEntry(null)}
      />}
    </div>
  );
}
