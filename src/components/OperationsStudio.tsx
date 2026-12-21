import { useEffect, useMemo, useState, type FormEvent } from 'react';
import './OperationsStudio.css';
import './OperationsCredentials.css';
import './OperationsAccounts.css';

type OperationsAccess = { role: string; canManageSeasons: boolean; canManageCredentials: boolean; canManageAccounts: boolean };
type Season = { id: string; slug: string; starts_at: string; ends_at: string; status: 'scheduled' | 'active' | 'closed'; score_entries: number; verified_matches: number };
type MatchPlayer = { side: number; nickname: string; score: string | number | null; outcome: string | null };
type Match = { id: string; mode: string; status: string; rules_version: string; content_version: string; created_at: string; finished_at: string | null; players: MatchPlayer[]; command_count: number; rejected_command_count: number };
type AuditEvent = { id: number; action: string; target_id: string; actor_role: string; actor_key_id: string; detail_json: Record<string, unknown>; created_at: string };
type AdminCredential = { id: string; key_id: string; label: string; role: string; issued_by_key_id: string; created_at: string; expires_at: string; revoked_at: string | null };
type SupportAccount = { id: string; nickname: string; email_hint: string; status: 'active' | 'suspended' | 'deleted'; created_at: string; email_verified: boolean; last_seen_at: string | null; cloud_revision: number; match_count: number };
type OperationsTab = 'overview' | 'seasons' | 'matches' | 'audit' | 'credentials' | 'accounts';

const roleNames: Record<string, string> = { owner: '应急管理员', content_reviewer: '内容审核', content_publisher: '内容发布', release_manager: '发布管理', operations_viewer: '运营只读', operations_manager: '赛季管理员' };
const accountStatusNames: Record<SupportAccount['status'], string> = { active: '正常', suspended: '已封禁', deleted: '已删除' };
const seasonStatusNames: Record<Season['status'], string> = { scheduled: '待开启', active: '进行中', closed: '已结束' };
const auditActionNames: Record<string, string> = { season_created: '创建赛季', season_activated: '开启赛季', season_closed: '结束赛季', admin_credential_issued: '签发管理凭证', admin_credential_revoked: '撤销管理凭证', account_suspended: '封禁账号', account_reactivated: '恢复账号' };
const matchModeNames: Record<string, string> = { precision: '性能擂台', build: '装机挑战', 'tower-defense': '硬件防线', multiplayer: '实时对战' };

function apiMessage(payload: unknown, fallback: string): string {
  if (typeof payload === 'object' && payload !== null && 'error' in payload) {
    const code = String(payload.error);
    const messages: Record<string, string> = {
      unauthorized: '凭证无效。请检查运营凭证后重试。', insufficient_admin_scope: '此凭证没有执行该操作的权限。',
      season_slug_exists: '赛季代号已存在，请换一个代号。', season_not_found: '赛季不存在，可能已被移除。',
      season_closed: '已结束的赛季不能重新开启。', season_outside_active_window: '只有在设定的开始与结束时间内才能开启赛季。',
      another_season_active: '请先结束当前进行中的赛季，再开启新赛季。', season_transition_unchanged: '赛季已经处于该状态。',
      admin_credential_not_found: '管理凭证不存在。', admin_credential_already_revoked: '该凭证已经撤销。',
      account_not_found: '账号不存在。', account_status_unchanged: '账号已经处于该状态。',
      deleted_account_cannot_be_restored: '已删除账号不能通过运营台恢复。',
    };
    return messages[code] ?? `${fallback}（${code}）`;
  }
  return fallback;
}

async function request<T>(secret: string, path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { Authorization: `Bearer ${secret}`, Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
    cache: 'no-store',
  });
  const payload: unknown = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(apiMessage(payload, `运营接口请求失败（${response.status}）。`));
  return payload as T;
}

function dateLabel(value: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function localDateTime(value: Date) {
  return new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function OperationsStudio() {
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [token, setToken] = useState('');
  const [connected, setConnected] = useState(false);
  const [access, setAccess] = useState<OperationsAccess | null>(null);
  const [tab, setTab] = useState<OperationsTab>('overview');
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [credentials, setCredentials] = useState<AdminCredential[]>([]);
  const [issuedToken, setIssuedToken] = useState('');
  const [supportAccounts, setSupportAccounts] = useState<SupportAccount[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [slug, setSlug] = useState('season-next');
  const [startsAt, setStartsAt] = useState(() => localDateTime(new Date()));
  const [endsAt, setEndsAt] = useState(() => localDateTime(new Date(Date.now() + 30 * 24 * 60 * 60_000)));
  const [credentialLabel, setCredentialLabel] = useState('');
  const [credentialRole, setCredentialRole] = useState('operations_viewer');
  const [credentialDays, setCredentialDays] = useState(30);
  const [accountQuery, setAccountQuery] = useState('');

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const activeSeason = useMemo(() => seasons.find((season) => season.status === 'active') ?? null, [seasons]);
  const recentMatchCount = matches.length;
  const totalSeasonScores = seasons.reduce((sum, season) => sum + Number(season.score_entries || 0), 0);

  async function loadData(secret: string, includeCredentials = false) {
    const [seasonResult, matchResult, auditResult, credentialResult] = await Promise.all([
      request<{ seasons: Season[] }>(secret, '/api/admin/ops/seasons'),
      request<{ matches: Match[] }>(secret, '/api/admin/ops/matches?limit=50'),
      request<{ events: AuditEvent[] }>(secret, '/api/admin/ops/audit?limit=50'),
      includeCredentials
        ? request<{ credentials: AdminCredential[] }>(secret, '/api/admin/ops/credentials')
        : Promise.resolve({ credentials: [] as AdminCredential[] }),
    ]);
    setSeasons(seasonResult.seasons);
    setMatches(matchResult.matches);
    setEvents(auditResult.events);
    setCredentials(credentialResult.credentials);
  }

  async function connect(event: FormEvent) {
    event.preventDefault();
    const secret = token.trim();
    if (!secret || busy) return;
    setBusy(true);
    setNotice('正在验证运营凭证…');
    try {
      const result = await request<OperationsAccess>(secret, '/api/admin/ops/access');
      await loadData(secret, result.canManageCredentials);
      setAccess(result);
      setConnected(true);
      setNotice('运营工作台已连接。');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '无法连接运营工作台。');
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    if (!connected || busy) return;
    setBusy(true);
    try {
      await loadData(token.trim(), access?.canManageCredentials);
      setNotice('数据已刷新。');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '刷新失败。');
    } finally {
      setBusy(false);
    }
  }

  async function createSeason(event: FormEvent) {
    event.preventDefault();
    if (!access?.canManageSeasons || busy) return;
    const starts = new Date(startsAt);
    const ends = new Date(endsAt);
    if (Number.isNaN(starts.getTime()) || Number.isNaN(ends.getTime()) || ends <= starts) {
      setNotice('结束时间必须晚于开始时间。');
      return;
    }
    setBusy(true);
    try {
      await request(token.trim(), '/api/admin/ops/seasons', { method: 'POST', body: JSON.stringify({ slug: slug.trim(), startsAt: starts.toISOString(), endsAt: ends.toISOString() }) });
      await loadData(token.trim());
      setNotice(`赛季 ${slug.trim()} 已创建为待开启状态。`);
      setSlug(`season-${new Date().getFullYear()}-${String(new Date().getMonth() + 2).padStart(2, '0')}`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '赛季创建失败。');
    } finally {
      setBusy(false);
    }
  }

  async function transitionSeason(season: Season, status: 'active' | 'closed') {
    if (!access?.canManageSeasons || busy) return;
    if (status === 'closed' && !window.confirm(`结束「${season.slug}」？结束后不可重新开启。`)) return;
    setBusy(true);
    try {
      await request(token.trim(), `/api/admin/ops/seasons/${encodeURIComponent(season.id)}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      await loadData(token.trim());
      setNotice(status === 'active' ? `赛季 ${season.slug} 已开启。` : `赛季 ${season.slug} 已结束。`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '赛季状态更新失败。');
    } finally {
      setBusy(false);
    }
  }

  async function createCredential(event: FormEvent) {
    event.preventDefault();
    if (!access?.canManageCredentials || busy) return;
    setBusy(true);
    setIssuedToken('');
    try {
      const result = await request<{ credential: AdminCredential & { token: string } }>(token.trim(), '/api/admin/ops/credentials', {
        method: 'POST',
        body: JSON.stringify({ label: credentialLabel.trim(), role: credentialRole, expiresInDays: credentialDays }),
      });
      setIssuedToken(result.credential.token);
      await loadData(token.trim(), true);
      setCredentialLabel('');
      setNotice(`已签发「${result.credential.label}」，请现在复制并放入安全的密码管理器。`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '凭证签发失败。');
    } finally {
      setBusy(false);
    }
  }

  async function revokeCredential(credential: AdminCredential) {
    if (!access?.canManageCredentials || busy) return;
    if (!window.confirm(`撤销「${credential.label}」？撤销会立即阻止该凭证继续访问。`)) return;
    setBusy(true);
    try {
      await request(token.trim(), `/api/admin/ops/credentials/${encodeURIComponent(credential.id)}`, { method: 'DELETE' });
      await loadData(token.trim(), true);
      setIssuedToken('');
      setNotice(`凭证「${credential.label}」已撤销。`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '凭证撤销失败。');
    } finally {
      setBusy(false);
    }
  }

  async function copyIssuedToken() {
    if (!issuedToken) return;
    try {
      await navigator.clipboard.writeText(issuedToken);
      setNotice('凭证已复制。请存入安全的密码管理器；离开页面后无法再次查看。');
    } catch {
      setNotice('浏览器未允许复制。请手动复制一次性凭证并妥善保存。');
    }
  }

  async function fetchSupportAccounts(query: string) {
    const result = await request<{ accounts: SupportAccount[] }>(token.trim(), `/api/admin/ops/accounts?q=${encodeURIComponent(query)}`);
    setSupportAccounts(result.accounts);
  }

  async function searchAccounts(event: FormEvent) {
    event.preventDefault();
    const query = accountQuery.trim();
    if (!access?.canManageAccounts || busy || query.length < 2) return;
    setBusy(true);
    try {
      await fetchSupportAccounts(query);
      setNotice('账户查询完成；邮箱只显示掩码，账号密码和存档内容不会显示。');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '账户查询失败。');
    } finally {
      setBusy(false);
    }
  }

  async function transitionAccount(account: SupportAccount, status: 'active' | 'suspended') {
    if (!access?.canManageAccounts || busy) return;
    const reason = window.prompt(`请填写「${account.nickname}」${status === 'suspended' ? '封禁' : '恢复'}原因（至少 8 个字）：`);
    if (reason === null) return;
    if (reason.trim().length < 8) {
      setNotice('处理原因至少需要 8 个字，未提交变更。');
      return;
    }
    const actionName = status === 'suspended' ? '封禁' : '恢复';
    if (!window.confirm(`确认${actionName}「${account.nickname}」？封禁会撤销所有登录会话并结束未完成对局。`)) return;
    setBusy(true);
    try {
      const result = await request<{ account: { id: string; status: SupportAccount['status'] }; revokedSessions: number; voidedMatches: number }>(
        token.trim(),
        `/api/admin/ops/accounts/${encodeURIComponent(account.id)}`,
        { method: 'PATCH', body: JSON.stringify({ status, reason: reason.trim() }) },
      );
      await Promise.all([
        fetchSupportAccounts(accountQuery.trim()),
        loadData(token.trim(), access?.canManageCredentials),
      ]);
      setNotice(status === 'suspended'
        ? `账号已封禁，撤销 ${result.revokedSessions} 个会话，作废 ${result.voidedMatches} 场未完成对局。`
        : '账号已恢复；玩家需要重新登录。');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '账号状态更新失败。');
    } finally {
      setBusy(false);
    }
  }

  function disconnect() {
    setConnected(false);
    setAccess(null);
    setToken('');
    setSeasons([]);
    setMatches([]);
    setEvents([]);
    setCredentials([]);
    setIssuedToken('');
    setSupportAccounts([]);
    setNotice('凭证已从当前页面内存清除。');
  }

  return (
    <main className="ops-studio">
      <div className="ops-topbar">
        <a href="/" className="ops-brand"><span className="ops-brand-mark">PC</span><span>PC WORLD <small>OPERATIONS</small></span></a>
        <div className="ops-topbar-actions">
          <span className="ops-private-tag"><i /> 仅限授权运营人员</span>
          <a href="/" className="ops-game-link">返回游戏 ↗</a>
        </div>
      </div>

      {!connected ? (
        <section className="ops-connect-card">
          <span className="ops-kicker">LIVE OPS / ACCESS GATE</span>
          <h1>赛季与赛事运营</h1>
          <p>查看在线比赛、赛季成绩和操作审计。凭证只保存在此页面内存中，关闭页面即清除。</p>
          <form onSubmit={connect} className="ops-connect-form">
            <label htmlFor="ops-token">运营凭证</label>
            <div className="ops-token-row"><input id="ops-token" type="password" autoComplete="off" spellCheck={false} value={token} onChange={(event) => setToken(event.target.value)} placeholder="输入运营只读或赛季管理凭证" /><button type="submit" disabled={busy || !token.trim()}>{busy ? '连接中…' : '进入工作台'}</button></div>
          </form>
          <div className="ops-security-note"><span>▣</span><div><strong>独立权限与留痕</strong><small>运营凭证与内容发布凭证分开；赛季变更会写入只追加审计记录。</small></div></div>
          {notice && <p className="ops-notice" role="status">{notice}</p>}
        </section>
      ) : (
        <div className="ops-shell">
          <header className="ops-hero">
            <div><span className="ops-kicker">LIVE SERVICE / CONTROL ROOM</span><h1>赛季与赛事运营</h1><p>管理排行榜周期，查看比赛运行情况，并追踪赛季状态变更。</p></div>
            <div className="ops-hero-actions"><span className="ops-role-pill">{roleNames[access?.role ?? ''] ?? access?.role}</span><button className="ops-secondary-button" type="button" onClick={refresh} disabled={busy}>↻ 刷新</button><button className="ops-secondary-button" type="button" onClick={disconnect}>退出</button></div>
          </header>

          <section className="ops-stat-grid" aria-label="运营概览">
            <article><span>当前赛季</span><strong>{activeSeason?.slug ?? '暂无进行中赛季'}</strong><small>{activeSeason ? `${dateLabel(activeSeason.ends_at)} 结束` : '可从赛季管理中创建并开启'}</small></article>
            <article><span>赛季成绩记录</span><strong>{totalSeasonScores.toLocaleString('zh-CN')}</strong><small>所有赛季累计</small></article>
            <article><span>近期对局</span><strong>{recentMatchCount}</strong><small>最近 50 场服务端记录</small></article>
            <article><span>变更审计</span><strong>{events.length}</strong><small>最近 50 条只追加事件</small></article>
          </section>

          <nav className="ops-tabs" aria-label="运营页面">
            {([['overview', '总览'], ['seasons', '赛季'], ['matches', '近期比赛'], ['audit', '操作审计'], ...(access?.canManageCredentials ? [['credentials', '管理凭证'] as const] : []), ...(access?.canManageAccounts ? [['accounts', '账号审计'] as const] : [])] as const).map(([key, label]) => <button key={key} type="button" className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{label}</button>)}
          </nav>

          {tab === 'overview' && <section className="ops-overview-grid">
            <article className="ops-panel ops-current-season"><span className="ops-kicker">CURRENT SEASON</span><h2>{activeSeason?.slug ?? '赛季尚未开启'}</h2><p>{activeSeason ? `开放时间 ${dateLabel(activeSeason.starts_at)} — ${dateLabel(activeSeason.ends_at)}` : '创建赛季后，玩家的正式成绩会进入当前周期排行榜。'}</p><div className="ops-season-numbers"><span><b>{activeSeason?.score_entries ?? 0}</b> 条成绩</span><span><b>{activeSeason?.verified_matches ?? 0}</b> 场验证对局</span></div><button className="ops-primary-button" type="button" onClick={() => setTab('seasons')}>打开赛季管理 <span>→</span></button></article>
            <article className="ops-panel"><div className="ops-panel-heading"><div><span className="ops-kicker">RECENT MATCHES</span><h2>最近比赛</h2></div><button className="ops-text-button" type="button" onClick={() => setTab('matches')}>全部记录 →</button></div>{matches.slice(0, 5).map((match) => <div className="ops-mini-match" key={match.id}><span className="ops-mode-dot" /><strong>{matchModeNames[match.mode] ?? match.mode}</strong><small>{dateLabel(match.created_at)}</small><em>{match.status === 'completed' ? '完成' : match.status}</em></div>)}{matches.length === 0 && <p className="ops-empty">暂无比赛记录。</p>}</article>
          </section>}

          {tab === 'seasons' && <section className="ops-panel">
            <div className="ops-panel-heading"><div><span className="ops-kicker">SEASON CONTROL</span><h2>赛季周期</h2></div><span className="ops-muted">创建、开启或结束排行榜周期</span></div>
            {access?.canManageSeasons && <form className="ops-season-form" onSubmit={createSeason}>
              <label>赛季代号<input required minLength={3} maxLength={48} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={slug} onChange={(event) => setSlug(event.target.value)} /></label>
              <label>开始时间<input required type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /></label>
              <label>结束时间<input required type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} /></label>
              <button className="ops-primary-button" type="submit" disabled={busy}>创建待开启赛季 <span>＋</span></button>
            </form>}
            {!access?.canManageSeasons && <div className="ops-readonly-note">当前凭证仅有只读权限。赛季管理操作已隐藏。</div>}
            <div className="ops-season-list">
              {seasons.map((season) => <article className="ops-season-row" key={season.id}>
                <div className="ops-season-main"><span className={`ops-status status-${season.status}`}>{seasonStatusNames[season.status]}</span><strong>{season.slug}</strong><small>{dateLabel(season.starts_at)} — {dateLabel(season.ends_at)}</small></div>
                <div className="ops-season-stats"><span><b>{Number(season.score_entries).toLocaleString('zh-CN')}</b> 成绩</span><span><b>{Number(season.verified_matches).toLocaleString('zh-CN')}</b> 对局</span></div>
                {access?.canManageSeasons && <div className="ops-season-actions">{season.status === 'scheduled' && <button type="button" onClick={() => transitionSeason(season, 'active')} disabled={busy}>开启赛季</button>}{season.status === 'active' && <button type="button" className="danger" onClick={() => transitionSeason(season, 'closed')} disabled={busy}>结束赛季</button>}</div>}
              </article>)}
              {seasons.length === 0 && <p className="ops-empty">还没有赛季记录。</p>}
            </div>
          </section>}

          {tab === 'matches' && <section className="ops-panel"><div className="ops-panel-heading"><div><span className="ops-kicker">VERIFIED MATCHES</span><h2>最近 50 场比赛</h2></div><span className="ops-muted">不显示邮箱或账号 ID</span></div><div className="ops-table-wrap"><table className="ops-table"><thead><tr><th>玩法</th><th>状态 / 参与者</th><th>规则与内容</th><th>操作记录</th><th>时间</th></tr></thead><tbody>{matches.map((match) => <tr key={match.id}><td><strong>{matchModeNames[match.mode] ?? match.mode}</strong><small>{match.id.slice(0, 8)}</small></td><td><span className="ops-match-status">{match.status === 'completed' ? '已完成' : match.status === 'abandoned' ? '已中断' : match.status}</span><small>{match.players.map((player) => `${player.nickname}${player.score == null ? '' : ` · ${player.score}`}`).join(' / ') || '无参与者'}</small></td><td><strong>{match.rules_version}</strong><small>{match.content_version}</small></td><td>{Number(match.command_count)} 条<span className={Number(match.rejected_command_count) ? 'ops-rejected-count' : ''}>{Number(match.rejected_command_count) ? ` · ${match.rejected_command_count} 条拒绝` : ''}</span></td><td>{dateLabel(match.created_at)}<small>{match.finished_at ? `结束 ${dateLabel(match.finished_at)}` : ''}</small></td></tr>)}</tbody></table></div>{matches.length === 0 && <p className="ops-empty">暂无服务端比赛记录。</p>}</section>}

          {tab === 'audit' && <section className="ops-panel"><div className="ops-panel-heading"><div><span className="ops-kicker">APPEND-ONLY LOG</span><h2>赛季变更审计</h2></div><span className="ops-muted">管理员凭证仅显示不可逆指纹</span></div><div className="ops-audit-list">{events.map((event) => <article className="ops-audit-row" key={event.id}><span className="ops-audit-icon">↗</span><div><strong>{auditActionNames[event.action] ?? event.action}</strong><small>{event.detail_json.slug ? `赛季 ${String(event.detail_json.slug)}` : `目标 ${event.target_id.slice(0, 8)}`} · {roleNames[event.actor_role] ?? event.actor_role} · 凭证 ${event.actor_key_id}</small></div><time>{dateLabel(event.created_at)}</time></article>)}{events.length === 0 && <p className="ops-empty">暂无赛季变更记录。</p>}</div></section>}

          {notice && <p className="ops-notice" role="status">{notice}</p>}
          {tab === 'accounts' && access?.canManageAccounts && <section className="ops-panel">
            <div className="ops-panel-heading"><div><span className="ops-kicker">ACCOUNT SUPPORT / OWNER ONLY</span><h2>账号审计与恢复</h2></div><span className="ops-muted">敏感操作仅部署级 owner 可执行</span></div>
            <form className="ops-account-search" onSubmit={searchAccounts}>
              <label htmlFor="ops-account-query">邮箱精确匹配，或昵称前缀</label>
              <div><input id="ops-account-query" type="search" autoComplete="off" minLength={2} maxLength={254} value={accountQuery} onChange={(event) => setAccountQuery(event.target.value)} placeholder="输入完整邮箱或昵称开头" /><button type="submit" disabled={busy || accountQuery.trim().length < 2}>查询账号</button></div>
              <small>查询最多返回 25 个结果；不展示完整邮箱、密码、登录令牌或云存档内容。</small>
            </form>
            <div className="ops-support-account-list">{supportAccounts.map((account) => <article className="ops-support-account" key={account.id}>
              <div className="ops-support-account-heading"><div><span className={`ops-credential-state ${account.status === 'active' ? '' : account.status === 'suspended' ? 'revoked' : 'expired'}`}>{accountStatusNames[account.status]}</span><strong>{account.nickname}</strong><small>{account.email_hint} · {account.email_verified ? '邮箱已验证' : '邮箱未验证'}</small></div><span className="ops-account-created">注册于 {dateLabel(account.created_at)}</span></div>
              <div className="ops-account-metadata"><span>{Number(account.match_count).toLocaleString('zh-CN')} 场比赛</span><span>云档修订 {Number(account.cloud_revision)}</span><span>最近活动 {dateLabel(account.last_seen_at)}</span></div>
              {account.status !== 'deleted' && <div className="ops-account-actions"><button type="button" className={account.status === 'active' ? 'ops-revoke-button' : 'ops-account-restore'} disabled={busy} onClick={() => transitionAccount(account, account.status === 'active' ? 'suspended' : 'active')}>{account.status === 'active' ? '封禁账号' : '恢复账号'}</button></div>}
            </article>)}{supportAccounts.length === 0 && <p className="ops-empty">{accountQuery.trim().length >= 2 ? '没有匹配的账号。' : '输入完整邮箱或至少两个字符的昵称前缀开始查询。'}</p>}</div>
          </section>}
          {tab === 'credentials' && access?.canManageCredentials && <section className="ops-panel">
            <div className="ops-panel-heading"><div><span className="ops-kicker">SCOPED ACCESS KEYS</span><h2>管理凭证</h2></div><span className="ops-muted">仅部署级应急管理员可以签发或撤销</span></div>
            <form className="ops-credential-form" onSubmit={createCredential}>
              <label>凭证用途<input required minLength={2} maxLength={64} value={credentialLabel} onChange={(event) => setCredentialLabel(event.target.value)} placeholder="例如：内容审核值班" /></label>
              <label>最小权限<select value={credentialRole} onChange={(event) => setCredentialRole(event.target.value)}><option value="operations_viewer">运营只读</option><option value="operations_manager">赛季管理员</option><option value="content_reviewer">内容审核</option><option value="content_publisher">内容发布</option><option value="release_manager">内容发布管理</option></select></label>
              <label>有效天数<select value={credentialDays} onChange={(event) => setCredentialDays(Number(event.target.value))}><option value={7}>7 天</option><option value={30}>30 天</option><option value={60}>60 天</option><option value={90}>90 天</option></select></label>
              <button className="ops-primary-button" type="submit" disabled={busy || credentialLabel.trim().length < 2}>签发一次性凭证 <span>＋</span></button>
            </form>
            {issuedToken && <div className="ops-issued-token" role="status"><div><strong>新凭证只显示这一次</strong><small>复制并交给对应值班人员，建议存入团队密码管理器。</small></div><code>{issuedToken}</code><button type="button" onClick={copyIssuedToken}>复制凭证</button></div>}
            <div className="ops-credential-list">{credentials.map((credential) => <article className="ops-credential-row" key={credential.id}>
              <div className="ops-credential-main"><span className={`ops-credential-state ${credential.revoked_at ? 'revoked' : new Date(credential.expires_at).getTime() <= clockNow ? 'expired' : ''}`}>{credential.revoked_at ? '已撤销' : new Date(credential.expires_at).getTime() <= clockNow ? '已过期' : '有效'}</span><strong>{credential.label}</strong><small>{roleNames[credential.role] ?? credential.role} · 凭证 {credential.key_id} · 到期 {dateLabel(credential.expires_at)}</small></div>
              {!credential.revoked_at && new Date(credential.expires_at).getTime() > clockNow && <button type="button" className="ops-revoke-button" disabled={busy} onClick={() => revokeCredential(credential)}>立即撤销</button>}
            </article>)}{credentials.length === 0 && <p className="ops-empty">还没有后台签发的管理凭证。</p>}</div>
            <p className="ops-credential-footnote">凭证只保存哈希；系统不提供明文找回。丢失时请撤销并重新签发。部署环境中的应急管理员凭证仍需通过密钥管理流程轮换。</p>
          </section>}
          <footer className="ops-footer"><span>PC WORLD · OPERATIONS CONSOLE</span><span>凭证不写入 URL、本地存储或游戏存档</span></footer>
        </div>
      )}
    </main>
  );
}
