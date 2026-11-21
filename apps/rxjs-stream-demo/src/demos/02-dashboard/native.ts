import {
  createAlertEvent,
  nextCpuSample,
  nextMemorySample,
  nextOnlineUsersSample,
  type DashboardAlert,
} from '../../common/mock-api';
import type { StreamLogger } from '../../utils/logger';

export interface DashboardSnapshot {
  cpu: number;
  cpuSampleCount: number;
  cpuCumulativeSum: number;
  memory: number;
  onlineUsers: number;
  latestAlert: DashboardAlert;
  sourceReason: string;
}

export interface DashboardSourceState {
  cpuActive: boolean;
  memoryActive: boolean;
  usersActive: boolean;
  alertsActive: boolean;
}

export interface DashboardHooks {
  getSourceState: () => DashboardSourceState;
  getUseCpuBuffer: () => boolean;
  onCpuRawSample: (value: number) => void;
  onMemoryRawSample: (value: number) => void;
  onUsersRawSample: (value: number) => void;
  onAlertRawSample: (alert: DashboardAlert) => void;
  onSnapshot: (snapshot: DashboardSnapshot) => void;
  onWaitNotice: (pendingSources: string[]) => void;
  registerManualAlertTrigger: (fn: () => void) => void;
  logger: StreamLogger;
}

export function mountNativeDashboard(hooks: DashboardHooks): () => void {
  let cpuVal = 42;
  let memVal = 58;
  let usersVal = 840;
  let cpuSampleCount = 0;
  let cpuCumulativeSum = 0;

  let latestCpu: number | null = null;
  let latestMemory: number | null = null;
  let latestUsers: number | null = null;
  let latestAlert: DashboardAlert | null = null;

  let cpuBuffer: number[] = [];
  let destroyed = false;

  const tryRender = (reason: string) => {
    if (destroyed) return;
    const missing: string[] = [];
    if (latestCpu === null) missing.push('CPU');
    if (latestMemory === null) missing.push('内存');
    if (latestUsers === null) missing.push('在线用户');
    if (latestAlert === null) missing.push('系统告警');

    if (missing.length > 0) {
      hooks.onWaitNotice(missing);
      return;
    }

    hooks.onSnapshot({
      cpu: latestCpu!,
      cpuSampleCount,
      cpuCumulativeSum,
      memory: latestMemory!,
      onlineUsers: latestUsers!,
      latestAlert: latestAlert!,
      sourceReason: reason,
    });
  };

  // 1. Independent CPU 1s polling
  const emitCpu = () => {
    if (destroyed || !hooks.getSourceState().cpuActive) return;
    cpuVal = nextCpuSample(cpuVal);
    cpuSampleCount += 1;
    cpuCumulativeSum += cpuVal;
    hooks.onCpuRawSample(cpuVal);

    if (hooks.getUseCpuBuffer()) {
      cpuBuffer.push(cpuVal);
      hooks.logger.log('NATIVE', `CPU 采样 ${cpuVal}% 已暂存手动缓冲数组 (${cpuBuffer.length} 条)`, 'muted');
    } else {
      latestCpu = cpuVal;
      hooks.logger.log('NATIVE', `setInterval(1000) 拉取 CPU: ${cpuVal}%`, 'info');
      tryRender('CPU 轮询 (1s)');
    }
  };

  // Manual 5s buffer flush for Native mode
  const bufferFlushTimer = window.setInterval(() => {
    if (destroyed || !hooks.getUseCpuBuffer() || cpuBuffer.length === 0) return;
    const avg = Math.round(cpuBuffer.reduce((s, v) => s + v, 0) / cpuBuffer.length);
    const count = cpuBuffer.length;
    cpuBuffer = [];
    latestCpu = avg;
    hooks.logger.log('NATIVE', `手动定时器计算 5s CPU 均值: ${avg}% (共 ${count} 条)`, 'success');
    tryRender('CPU 5s 均值批处理');
  }, 5000);

  // 2. Independent Memory 3s polling
  const emitMemory = () => {
    if (destroyed || !hooks.getSourceState().memoryActive) return;
    memVal = nextMemorySample(memVal);
    latestMemory = memVal;
    hooks.onMemoryRawSample(memVal);
    hooks.logger.log('NATIVE', `setInterval(3000) 拉取内存: ${memVal}%`, 'info');
    tryRender('内存轮询 (3s)');
  };

  // 3. Independent Online Users WebSocket simulation (irregular 1.1s - 2.3s)
  let usersTimer: number | undefined;
  const scheduleUsers = () => {
    const delay = 1100 + Math.round(Math.random() * 1200);
    usersTimer = window.setTimeout(() => {
      if (destroyed) return;
      if (hooks.getSourceState().usersActive) {
        usersVal = nextOnlineUsersSample(usersVal);
        latestUsers = usersVal;
        hooks.onUsersRawSample(usersVal);
        hooks.logger.log('WS', `socket.onmessage ONLINE_USERS -> ${usersVal} 人`, 'info');
        tryRender('WebSocket 在线人数');
      }
      scheduleUsers();
    }, delay);
  };

  // 4. Independent Alerts WebSocket simulation (irregular 3.5s - 6.5s)
  let alertsTimer: number | undefined;
  const pushAlert = (manual = false) => {
    const alert = createAlertEvent(
      manual ? '手动注入测试告警：核心接口延迟抖动' : undefined,
      manual ? 'CRITICAL' : undefined,
    );
    latestAlert = alert;
    hooks.onAlertRawSample(alert);
    hooks.logger.log('WS', `socket.onmessage ALERT [${alert.level}] -> ${alert.message}`, alert.level === 'CRITICAL' ? 'warn' : 'info');
    tryRender(manual ? '手动告警推送' : 'WebSocket 系统告警');
  };

  const scheduleAlerts = () => {
    const delay = 3500 + Math.round(Math.random() * 3000);
    alertsTimer = window.setTimeout(() => {
      if (destroyed) return;
      if (hooks.getSourceState().alertsActive) {
        pushAlert(false);
      }
      scheduleAlerts();
    }, delay);
  };

  hooks.registerManualAlertTrigger(() => {
    if (!destroyed) pushAlert(true);
  });

  // Initial ticks for immediate feedback
  emitCpu();
  emitMemory();
  const initUsers = window.setTimeout(() => {
    if (!destroyed && hooks.getSourceState().usersActive) {
      usersVal = nextOnlineUsersSample(usersVal);
      latestUsers = usersVal;
      hooks.onUsersRawSample(usersVal);
      tryRender('WebSocket 初始人数');
    }
  }, 450);
  const initAlert = window.setTimeout(() => {
    if (!destroyed && hooks.getSourceState().alertsActive) {
      pushAlert(false);
    }
  }, 900);

  const cpuTimer = window.setInterval(emitCpu, 1000);
  const memTimer = window.setInterval(emitMemory, 3000);
  scheduleUsers();
  scheduleAlerts();

  hooks.logger.log('NATIVE', '已启动原生 4 个独立数据源 (setInterval + socket 回调)', 'info');

  return () => {
    destroyed = true;
    window.clearInterval(cpuTimer);
    window.clearInterval(memTimer);
    window.clearInterval(bufferFlushTimer);
    window.clearTimeout(initUsers);
    window.clearTimeout(initAlert);
    if (usersTimer) window.clearTimeout(usersTimer);
    if (alertsTimer) window.clearTimeout(alertsTimer);
    hooks.logger.log('SYSTEM', '已手动清理所有原生定时器与 WebSocket 监听器', 'warn');
  };
}
