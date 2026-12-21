import { Component, useEffect } from 'react';
import { Canvas, useThree, type CanvasProps } from '@react-three/fiber';
import './GameCanvas.css';

function ContextWatcher({ onLost }: { onLost: () => void }) {
  const canvas = useThree((state) => state.gl.domElement);
  useEffect(() => {
    const handleLost = (event: Event) => {
      event.preventDefault();
      onLost();
    };
    canvas.addEventListener('webglcontextlost', handleLost);
    return () => canvas.removeEventListener('webglcontextlost', handleLost);
  }, [canvas, onLost]);
  return null;
}

// Keep scene failures local. The surrounding game controls and saved state
// remain mounted when the browser cannot create or retain a WebGL context.
export class GameCanvas extends Component<CanvasProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  private handleLost = () => this.setState({ failed: true });
  private retry = () => this.setState({ failed: false });

  render() {
    if (this.state.failed) {
      return (
        <div className="game-scene-fallback" role="status">
          <div className="game-scene-fallback-mark" aria-hidden="true"><i /><i /><i /></div>
          <strong>3D 场景暂不可用</strong>
          <p>可以继续使用页面上的操作按钮。也可以重试加载场景。</p>
          <button type="button" onClick={this.retry}>重试 3D 场景</button>
        </div>
      );
    }
    const { children, ...props } = this.props;
    return <Canvas {...props}><ContextWatcher onLost={this.handleLost} />{children}</Canvas>;
  }
}
