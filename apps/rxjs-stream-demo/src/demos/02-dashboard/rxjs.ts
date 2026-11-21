import {
  Subject,
  Subscription,
  bufferTime,
  combineLatest,
  filter,
  map,
  scan,
  tap,
  timer,
} from 'rxjs';
import {
  createAlertEvent,
  nextCpuSample,
  nextMemorySample,
  nextOnlineUsersSample,
  type DashboardAlert,
} from '../../common/mock-api';
import type { DashboardHooks } from './native';

type WsMessage =
  | { type: 'ONLINE_USERS'; data: number }
  | { type: 'ALERT'; data: DashboardAlert };

export function mountRxjsDashboard(hooks: DashboardHooks): () => void {
  let cpuVal = 42;
  let memVal = 58;
  let usersVal = 840;
  let destroyed = false;

  const webSocket$ = new Subject<WsMessage>();
  let dashboardSub: Subscription | null = null;

  // 1. Independent CPU stream (1s)
  const cpuRaw$ = timer(0, 1000).pipe(
    filter(() => hooks.getSourceState().cpuActive),
    map(() => {
      cpuVal = nextCpuSample(cpuVal);
      return cpuVal;
    }),
    tap((val) => {
      hooks.onCpuRawSample(val);
      hooks.logger.log('RXJS', `cpu$ 发射 1s 采样: ${val}%`, 'info');
    }),
  );

  // Cumulative stats via scan()
  const cpuStats$ = cpuRaw$.pipe(
    scan(
      (acc, val) => ({
        value: val,
        count: acc.count + 1,
        sum: acc.sum + val,
      }),
      { value: 0, count: 0, sum: 0 },
    ),
  );

  // 2. Independent Memory stream (3s)
  const memory$ = timer(0, 3000).pipe(
    filter(() => hooks.getSourceState().memoryActive),
    map(() => {
      memVal = nextMemorySample(memVal);
      return memVal;
    }),
    tap((val) => {
      hooks.onMemoryRawSample(val);
      hooks.logger.log('RXJS', `memory$ 发射 3s 采样: ${val}%`, 'info');
    }),
  );

  // 3 & 4. WebSocket filtered sub-streams
  const onlineUsers$ = webSocket$.pipe(
    filter((msg): msg is Extract<WsMessage, { type: 'ONLINE_USERS' }> => msg.type === 'ONLINE_USERS'),
    map((msg) => msg.data),
    tap((val) => {
      hooks.onUsersRawSample(val);
      hooks.logger.log('WS', `onlineUsers$ 过滤收到在线人数: ${val}`, 'info');
    }),
  );

  const alerts$ = webSocket$.pipe(
    filter((msg): msg is Extract<WsMessage, { type: 'ALERT' }> => msg.type === 'ALERT'),
    map((msg) => msg.data),
    tap((alert) => {
      hooks.onAlertRawSample(alert);
      hooks.logger.log('WS', `alerts$ 收到告警 [${alert.level}]: ${alert.message}`, alert.level === 'CRITICAL' ? 'warn' : 'info');
    }),
  );

  // Independent WS emitters
  let usersTimer: number | undefined;
  const scheduleUsersWs = () => {
    const delay = 1100 + Math.round(Math.random() * 1200);
    usersTimer = window.setTimeout(() => {
      if (destroyed) return;
      if (hooks.getSourceState().usersActive) {
        usersVal = nextOnlineUsersSample(usersVal);
        webSocket$.next({ type: 'ONLINE_USERS', data: usersVal });
      }
      scheduleUsersWs();
    }, delay);
  };

  let alertsTimer: number | undefined;
  const scheduleAlertsWs = () => {
    const delay = 3500 + Math.round(Math.random() * 3000);
    alertsTimer = window.setTimeout(() => {
      if (destroyed) return;
      if (hooks.getSourceState().alertsActive) {
        webSocket$.next({ type: 'ALERT', data: createAlertEvent() });
      }
      scheduleAlertsWs();
    }, delay);
  };

  hooks.registerManualAlertTrigger(() => {
    if (!destroyed) {
      webSocket$.next({
        type: 'ALERT',
        data: createAlertEvent('手动注入测试告警：核心接口延迟抖动', 'CRITICAL'),
      });
    }
  });

  // Subscribe pipeline (rebuilt cleanly when bufferTime toggle changes if needed, or routed dynamically)
  const cpuView$ = hooks.getUseCpuBuffer()
    ? cpuStats$.pipe(
        bufferTime(5000),
        filter((items) => items.length > 0),
        map((items) => {
          const avg = Math.round(items.reduce((s, item) => s + item.value, 0) / items.length);
          const last = items[items.length - 1];
          hooks.logger.log('RXJS', `bufferTime(5000) 聚合 ${items.length} 条 CPU 采样 -> 均值 ${avg}%`, 'success');
          return { value: avg, count: last.count, sum: last.sum };
        }),
      )
    : cpuStats$;

  hooks.onWaitNotice(['CPU', '内存', '在线用户', '系统告警']);

  dashboardSub = combineLatest({
    cpuStats: cpuView$,
    memory: memory$,
    onlineUsers: onlineUsers$,
    latestAlert: alerts$,
  }).subscribe(({ cpuStats, memory, onlineUsers, latestAlert }) => {
    hooks.onSnapshot({
      cpu: cpuStats.value,
      cpuSampleCount: cpuStats.count,
      cpuCumulativeSum: cpuStats.sum,
      memory,
      onlineUsers,
      latestAlert,
      sourceReason: hooks.getUseCpuBuffer() ? 'combineLatest (CPU 5s bufferTime)' : 'combineLatest (实时同步)',
    });
  });

  // Kick off independent WS emitters slightly staggered to reveal combineLatest waiting behavior
  const initUsers = window.setTimeout(() => {
    if (!destroyed && hooks.getSourceState().usersActive) {
      usersVal = nextOnlineUsersSample(usersVal);
      webSocket$.next({ type: 'ONLINE_USERS', data: usersVal });
    }
  }, 450);

  const initAlert = window.setTimeout(() => {
    if (!destroyed && hooks.getSourceState().alertsActive) {
      webSocket$.next({ type: 'ALERT', data: createAlertEvent() });
    }
  }, 900);

  scheduleUsersWs();
  scheduleAlertsWs();

  hooks.logger.log(
    'RXJS',
    `已建立 combineLatest 订阅 (${hooks.getUseCpuBuffer() ? '启用 bufferTime(5000) 批处理' : '实时直出模式'})`,
    'info',
  );

  return () => {
    destroyed = true;
    dashboardSub?.unsubscribe();
    webSocket$.complete();
    window.clearTimeout(initUsers);
    window.clearTimeout(initAlert);
    if (usersTimer) window.clearTimeout(usersTimer);
    if (alertsTimer) window.clearTimeout(alertsTimer);
    hooks.logger.log('SYSTEM', '调用 dashboard$.unsubscribe()，统一销毁所有数据源订阅', 'warn');
  };
}
