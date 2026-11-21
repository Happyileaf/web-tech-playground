export const SEARCH_NATIVE_CODE = `let timer: ReturnType<typeof setTimeout>;
let controller: AbortController | undefined;

input.addEventListener('input', event => {
  const keyword = (event.target as HTMLInputElement).value.trim();
  clearTimeout(timer);

  if (!keyword) return;

  timer = setTimeout(async () => {
    controller?.abort();
    controller = new AbortController();

    try {
      const response = await fetch(
        \`/api/search?q=\${encodeURIComponent(keyword)}\`,
        { signal: controller.signal }
      );
      const data = await response.json();
      render(data);
    } catch (error) {
      if ((error as Error).name !== 'AbortError') {
        showError(error);
      }
    }
  }, 500);
});`;

export const SEARCH_RXJS_CODE = `const search$ = fromEvent(input, 'input').pipe(
  map(e => (e.target as HTMLInputElement).value.trim()),
  filter(keyword => keyword.length > 0),
  debounceTime(500),
  distinctUntilChanged(),
  switchMap(keyword =>
    mockSearch$(keyword).pipe(
      catchError(error => {
        showError(error);
        return of(emptyResult);
      })
    )
  )
);

const subscription = search$.subscribe(data => render(data));`;

export const DASHBOARD_NATIVE_CODE = `let cpu, memory, onlineUsers, alerts;

const cpuTimer = setInterval(async () => {
  cpu = await fetchCpu();
  updateDashboard();
}, 1000);

const memTimer = setInterval(async () => {
  memory = await fetchMemory();
  updateDashboard();
}, 3000);

socket.addEventListener('message', event => {
  if (event.type === 'ONLINE_USERS') onlineUsers = event.data;
  if (event.type === 'ALERT') alerts = event.data;
  updateDashboard();
});`;

export const DASHBOARD_RXJS_CODE = `const cpu$ = timer(0, 1000).pipe(switchMap(() => fetchCpu$()));
const memory$ = timer(0, 3000).pipe(switchMap(() => fetchMemory$()));

// 切换高频批处理只需插入操作符：
const cpuView$ = useBuffer
  ? cpu$.pipe(
      bufferTime(5000),
      filter(vals => vals.length > 0),
      map(vals => vals.reduce((a, b) => a + b, 0) / vals.length)
    )
  : cpu$;

const dashboard$ = combineLatest({
  cpu: cpuView$,
  memory: memory$,
  onlineUsers: onlineUsers$,
  alerts: alerts$,
});`;

export const AUTOSAVE_NATIVE_CODE = `let debounceTimer: number | undefined;
let periodicTimer: number | undefined;
let isSaving = false;
const queue: SaveTask[] = [];

editor.addEventListener('input', () => {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => enqueueSave('debounce'), 2000);

  if (!periodicTimer) {
    periodicTimer = setTimeout(() => {
      periodicTimer = undefined;
      enqueueSave('periodic');
    }, 10000);
  }
});

saveBtn.addEventListener('click', () => enqueueSave('manual'));

async function flushQueue() {
  if (isSaving || queue.length === 0) return;
  isSaving = true;
  try {
    await saveDocument(queue.shift()!);
  } finally {
    isSaving = false;
    flushQueue();
  }
}`;

export const AUTOSAVE_RXJS_CODE = `const edit$ = fromEvent(editor, 'input');
const manualSave$ = fromEvent(saveButton, 'click');
const periodicSave$ = edit$.pipe(auditTime(10000));

const saveTrigger$ = merge(
  edit$.pipe(debounceTime(2000)).pipe(map(() => 'debounce')),
  periodicSave$.pipe(map(() => 'periodic')),
  manualSave$.pipe(map(() => 'manual'))
);

const subscription = saveTrigger$.pipe(
  concatMap(source =>
    saveDocument$(source).pipe(
      catchError(error => {
        showSaveError(error);
        return EMPTY; // 单次失败不终止整个自动保存流
      })
    )
  )
).subscribe(result => renderSaved(result));`;
