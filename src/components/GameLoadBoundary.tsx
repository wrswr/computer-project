import { Component, type ErrorInfo, type ReactNode } from 'react';
import { rememberModeForReload, type AppMode } from '../storage/mode-load-recovery';

export class GameLoadBoundary extends Component<{ children: ReactNode; mode?: AppMode; canReload?: boolean; onReturn?: () => void; returnLabel?: string }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('PC WORLD interface failed to render', { mode: this.props.mode, errorName: error.name, message: error.message }, error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const recovery = <>
      <span>PC WORLD · 航线连接</span>
      <h1>游戏界面载入失败</h1>
      <p>界面发生错误，网络中断或版本更新可能导致载入失败。重新载入页面可尝试恢复已保存的本机进度。</p>
      <button type="button" disabled={this.props.canReload === false} onClick={() => {
        if (this.props.mode) rememberModeForReload(this.props.mode);
        window.location.reload();
      }}>{this.props.canReload === false ? '正在保存进度…' : '重新载入'}</button>
      {this.props.onReturn && <button type="button" onClick={this.props.onReturn}>{this.props.returnLabel ?? '返回冒险世界'}</button>}
    </>;
    return this.props.onReturn
      ? <section className="game-load-recovery game-mode-recovery" role="alert">{recovery}</section>
      : <main className="game-load-recovery" role="alert">{recovery}</main>;
  }
}
