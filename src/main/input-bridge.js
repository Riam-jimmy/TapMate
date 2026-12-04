const { app } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

/**
 * 管理 native/input-hook.exe 子进程，按行解析 JSON 全局键鼠事件并派发给渲染进程。
 */
class InputBridge {
  constructor({ onEvent, onError }) {
    this.onEvent = onEvent;
    this.onError = onError || (() => {});
    this.proc = null;
    this.buffer = '';
    this.stopping = false;
    this.restartCount = 0;
    this.maxRestarts = 5;
    this.restartTimer = null;
  }

  getHookExecutablePath() {
    if (app && app.isPackaged) {
      return path.join(process.resourcesPath, 'native', 'input-hook.exe');
    }
    return path.resolve(__dirname, '..', '..', 'native', 'input-hook.exe');
  }

  start() {
    if (this.proc) return;
    this.stopping = false;
    const exePath = this.getHookExecutablePath();
    if (!fs.existsSync(exePath)) {
      this.onError(new Error(`未找到全局键鼠钩子程序: ${exePath}`));
      return;
    }

    const child = spawn(exePath, [], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true
    });

    this.proc = child;
    this.buffer = '';

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      this.buffer += chunk;
      let idx = this.buffer.indexOf('\n');
      while (idx !== -1) {
        const line = this.buffer.slice(0, idx).trim();
        this.buffer = this.buffer.slice(idx + 1);
        if (line.length > 0) {
          try {
            const evt = JSON.parse(line);
            this.onEvent(evt);
          } catch {
            // 忽略单行解析异常，保证高频率事件流不中断
          }
        }
        idx = this.buffer.indexOf('\n');
      }
    });

    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (errText) => {
      const trimmed = errText.trim();
      if (trimmed) {
        this.onError(new Error(trimmed));
      }
    });

    child.on('exit', (code) => {
      this.proc = null;
      if (this.stopping) return;
      if (code !== 0 && this.restartCount < this.maxRestarts) {
        this.restartCount += 1;
        this.restartTimer = setTimeout(() => {
          this.restartTimer = null;
          if (!this.stopping) this.start();
        }, 1000);
      }
    });

    child.on('error', (err) => {
      this.onError(err);
    });
  }

  stop() {
    this.stopping = true;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    const child = this.proc;
    this.proc = null;
    if (!child) return;

    try {
      child.stdin.end();
    } catch {
      // ignore
    }

    setTimeout(() => {
      try {
        if (!child.killed) child.kill();
      } catch {
        // ignore
      }
    }, 300);
  }
}

module.exports = { InputBridge };
