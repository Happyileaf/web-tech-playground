import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeftRight,
  Check,
  FlaskConical,
  Gauge,
  Play,
  RotateCcw,
  Settings2,
} from 'lucide-react';
import { ExperimentControls } from '../../components/ExperimentControls';
import { StatusBadge } from '../../components/StatusBadge';
import { METHOD_DEFINITIONS } from '../../core/measurement-model/methods';
import type {
  ExecutionMode,
  MethodCategory,
} from '../../core/measurement-model/types';
import { useNow } from '../../hooks/useNow';
import { useExperimentStore } from '../../stores/experiment-store';
import {
  EXECUTION_MODE_DESCRIPTIONS,
  EXECUTION_MODE_LABELS,
  formatDuration,
  formatMetricValue,
} from '../../utils/format';

const CATEGORY_ORDER: MethodCategory[] = ['active', 'passive', 'native', 'third-party'];

const EXECUTION_MODES: ExecutionMode[] = ['independent', 'sequential', 'parallel'];

const NumberField = ({
  label,
  value,
  unit,
  min,
  max,
  step = 1,
  onChange,
  hint,
}: {
  label: string;
  value: number;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
  hint?: string;
}) => (
  <label className="block">
    <span className="bnml-label">{label}</span>
    <div className="relative">
      <input
        type="number"
        className="bnml-input pr-12"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      {unit ? (
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-[#73736c]">
          {unit}
        </span>
      ) : null}
    </div>
    {hint ? <span className="mt-1 block text-[11px] text-[#8c8c85]">{hint}</span> : null}
  </label>
);

const ToggleField = ({
  label,
  checked,
  onChange,
  description,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  description?: string;
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="flex w-full items-start justify-between gap-3 rounded-lg border border-[#e3e3df] bg-[#fafaf9] px-3.5 py-3 text-left transition-colors hover:border-[#d4d4d0]"
  >
    <span>
      <span className="block text-sm text-[#2c2c28]">{label}</span>
      {description ? (
        <span className="mt-0.5 block text-[11px] leading-relaxed text-[#73736c]">{description}</span>
      ) : null}
    </span>
    <span
      className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full border transition-colors ${
        checked ? 'border-[#f6821f] bg-[#f6821f]' : 'border-[#d4d4d0] bg-[#e9e9e5]'
      }`}
    >
      <span
        className={`absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white transition-all ${
          checked ? 'left-[18px]' : 'left-0.5'
        }`}
      />
    </span>
  </button>
);

export const ExperimentPage = () => {
  const draftConfig = useExperimentStore((state) => state.draftConfig);
  const updateDraftConfig = useExperimentStore((state) => state.updateDraftConfig);
  const resetDraftConfig = useExperimentStore((state) => state.resetDraftConfig);
  const startExperiment = useExperimentStore((state) => state.startExperiment);
  const experiment = useExperimentStore((state) => state.experiment);
  const experimentStatus = useExperimentStore((state) => state.experimentStatus);
  const methodStatuses = useExperimentStore((state) => state.methodStatuses);
  const measurements = useExperimentStore((state) => state.measurements);
  const observations = useExperimentStore((state) => state.observations);
  const errors = useExperimentStore((state) => state.errors);

  const now = useNow(500, experimentStatus === 'running');
  const isActive = experimentStatus === 'running' || experimentStatus === 'paused';

  const groupedMethods = useMemo(
    () =>
      CATEGORY_ORDER.map((category) => ({
        category,
        label: METHOD_DEFINITIONS.find((method) => method.category === category)?.categoryLabel ?? category,
        methods: METHOD_DEFINITIONS.filter((method) => method.category === category),
      })),
    [],
  );

  const setCloudflareEnabled = (enabled: boolean): void => {
    const nextSelected = enabled
      ? Array.from(new Set([...draftConfig.selectedMethodIds, 'C01']))
      : draftConfig.selectedMethodIds.filter((id) => id !== 'C01');
    updateDraftConfig({ enableCloudflare: enabled, selectedMethodIds: nextSelected });
  };

  const setBusinessSimulationEnabled = (enabled: boolean): void => {
    const nextSelected = enabled
      ? Array.from(new Set([...draftConfig.selectedMethodIds, 'P03']))
      : draftConfig.selectedMethodIds.filter((id) => id !== 'P03');
    updateDraftConfig({ enableBusinessSimulation: enabled, selectedMethodIds: nextSelected });
  };

  const setIndependentMethod = (methodId: string): void => {
    updateDraftConfig({
      executionMode: 'independent',
      independentMethodId: methodId,
      selectedMethodIds: [methodId],
      enableCloudflare: methodId === 'C01',
      enableBusinessSimulation: methodId === 'P03',
    });
  };

  const handleModeChange = (mode: ExecutionMode): void => {
    if (mode === 'independent') {
      const targetId = draftConfig.independentMethodId ?? draftConfig.selectedMethodIds[0] ?? 'A01';
      setIndependentMethod(targetId);
      return;
    }
    updateDraftConfig({ executionMode: mode, independentMethodId: null });
  };

  const toggleMethod = (methodId: string): void => {
    if (methodId === 'C01') {
      setCloudflareEnabled(!draftConfig.enableCloudflare);
      return;
    }
    if (methodId === 'P03') {
      setBusinessSimulationEnabled(!draftConfig.enableBusinessSimulation);
      return;
    }
    const exists = draftConfig.selectedMethodIds.includes(methodId);
    const nextSelected = exists
      ? draftConfig.selectedMethodIds.filter((id) => id !== methodId)
      : [...draftConfig.selectedMethodIds, methodId];
    updateDraftConfig({ selectedMethodIds: nextSelected });
  };

  const elapsedMs = experiment ? Math.max(0, (experiment.endTime ?? now) - experiment.startTime) : 0;
  const durationMs = experiment?.config.durationMs ?? draftConfig.durationMs;
  const progressPercent = experiment
    ? experimentStatus === 'completed'
      ? 100
      : Math.min(100, durationMs > 0 ? (elapsedMs / durationMs) * 100 : 0)
    : 0;

  const isMethodSelected = (methodId: string): boolean => {
    if (draftConfig.executionMode === 'independent') {
      return draftConfig.independentMethodId === methodId;
    }
    return draftConfig.selectedMethodIds.includes(methodId);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold text-[#1d1d1b]">
            <FlaskConical className="h-5 w-5 text-[#f6821f]" />
            实验配置
          </h1>
          <p className="mt-1 text-sm text-[#73736c]">
            选择测量方法、执行模式与测量参数，配置将随实验记录一同保存
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="bnml-btn bnml-btn-ghost" onClick={resetDraftConfig}>
            <RotateCcw className="h-4 w-4" />
            恢复默认配置
          </button>
          <button
            type="button"
            className="bnml-btn bnml-btn-primary"
            disabled={isActive || draftConfig.selectedMethodIds.length === 0}
            onClick={() => {
              void startExperiment();
            }}
          >
            <Play className="h-4 w-4" />
            {isActive ? '实验运行中' : '开始实验'}
          </button>
        </div>
      </div>

      {draftConfig.selectedMethodIds.length === 0 ? (
        <div className="rounded-lg border border-[#fde68a] bg-[#fffbeb] px-4 py-3 text-sm text-[#92400e]">
          请至少选择一种测量方法后再开始实验。
        </div>
      ) : null}

      {experiment ? (
        <section className="bnml-card">
          <div className="bnml-card-header">
            <div>
              <h2 className="bnml-card-title">
                <Gauge className="h-4 w-4 text-[#f6821f]" />
                当前实验
              </h2>
              <p className="bnml-card-subtitle">
                {experiment.name} · {EXECUTION_MODE_LABELS[experiment.executionMode]} · 已运行{' '}
                {formatDuration(elapsedMs)} / 计划 {formatDuration(durationMs)}
              </p>
            </div>
            <StatusBadge status={experimentStatus} />
          </div>
          <div className="bnml-card-body space-y-4">
            <div className="h-2 overflow-hidden rounded-full bg-[#f0f0ed]">
              <div
                className="h-full rounded-full bg-[#f6821f]"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {experiment.config.selectedMethodIds.map((methodId) => (
                <span key={methodId} className="bnml-chip">
                  <span className="bnml-mono">{methodId}</span>
                  <StatusBadge status={methodStatuses[methodId] ?? 'idle'} />
                </span>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <ExperimentControls />
              <div className="flex items-center gap-3 text-xs text-[#73736c]">
                <span>Measurement {measurements.length}</span>
                <span>Observation {observations.length}</span>
                <span>异常 {errors.length}</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/" className="bnml-btn bnml-btn-ghost">
                <Gauge className="h-4 w-4" />
                查看控制台
              </Link>
              <Link to="/comparison" className="bnml-btn bnml-btn-ghost">
                <ArrowLeftRight className="h-4 w-4" />
                查看方法对比
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      <section className="bnml-card">
        <div className="bnml-card-header">
          <div>
            <h2 className="bnml-card-title">
              <Settings2 className="h-4 w-4 text-[#f6821f]" />
              基本信息与执行模式
            </h2>
            <p className="bnml-card-subtitle">记录执行模式，避免并行主动测速之间的带宽竞争被误读</p>
          </div>
        </div>
        <div className="bnml-card-body space-y-4">
          <label className="block max-w-xl">
            <span className="bnml-label">实验名称</span>
            <input
              type="text"
              className="bnml-input"
              value={draftConfig.name}
              placeholder="例如：正常网络下各方法对比"
              onChange={(event) => updateDraftConfig({ name: event.target.value })}
            />
          </label>
          <div className="grid gap-3 md:grid-cols-3">
            {EXECUTION_MODES.map((mode) => {
              const active = draftConfig.executionMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => handleModeChange(mode)}
                  className={`rounded-lg border p-4 text-left transition-colors ${
                    active
                      ? 'border-[#f6821f] bg-[#fff4e8]'
                      : 'border-[#e3e3df] bg-[#fafaf9] hover:border-[#d4d4d0]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`text-sm font-medium ${active ? 'text-[#c2410c]' : 'text-[#2c2c28]'}`}>
                      {EXECUTION_MODE_LABELS[mode]}
                    </span>
                    {active ? <Check className="h-4 w-4 text-[#c2410c]" /> : null}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#73736c]">
                    {EXECUTION_MODE_DESCRIPTIONS[mode]}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-[1.05fr_0.95fr]">
        <section className="bnml-card">
          <div className="bnml-card-header">
            <div>
              <h2 className="bnml-card-title">
                <FlaskConical className="h-4 w-4 text-[#f6821f]" />
                测量方法
              </h2>
              <p className="bnml-card-subtitle">
                {draftConfig.executionMode === 'independent'
                  ? '独立执行模式下只运行所选单一方法，其他观察器与引擎不会启动'
                  : '主动测量、被动观测、浏览器原生 API 与第三方引擎可自由组合'}
              </p>
            </div>
            <span className="bnml-chip">已选 {draftConfig.selectedMethodIds.length} 个</span>
          </div>
          <div className="bnml-card-body space-y-4">
            {draftConfig.executionMode === 'independent' ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {METHOD_DEFINITIONS.map((method) => {
                  const selected = isMethodSelected(method.id);
                  return (
                    <button
                      key={method.id}
                      type="button"
                      onClick={() => setIndependentMethod(method.id)}
                      className={`flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors ${
                        selected
                          ? 'border-[#f6821f] bg-[#fff4e8]'
                          : 'border-[#e3e3df] bg-[#fafaf9] hover:border-[#d4d4d0]'
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                          selected
                            ? 'border-[#f6821f] bg-[#f6821f] text-white'
                            : 'border-[#c4c4bf]'
                        }`}
                      >
                        {selected ? <Check className="h-3 w-3" /> : null}
                      </span>
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="bnml-mono text-[11px] text-[#5f5f59]">{method.id}</span>
                          <span className="text-sm text-[#2c2c28]">{method.name}</span>
                        </span>
                        <span className="mt-0.5 block text-[11px] text-[#73736c]">
                          {method.semanticLabel}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-4">
                {groupedMethods.map((group) => (
                  <div key={group.category}>
                    <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-[#73736c]">
                      {group.label}
                    </p>
                    <div className="grid gap-2">
                      {group.methods.map((method) => {
                        const selected = isMethodSelected(method.id);
                        return (
                          <button
                            key={method.id}
                            type="button"
                            onClick={() => toggleMethod(method.id)}
                            className={`flex items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
                              selected
                                ? 'border-[#f6821f] bg-[#fff4e8]'
                                : 'border-[#e3e3df] bg-[#fafaf9] hover:border-[#d4d4d0]'
                            }`}
                          >
                            <span
                              className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                selected
                                  ? 'border-[#f6821f] bg-[#f6821f] text-white'
                                  : 'border-[#c4c4bf]'
                              }`}
                            >
                              {selected ? <Check className="h-3 w-3" /> : null}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex flex-wrap items-center gap-2">
                                <span className="bnml-mono text-[11px] text-[#5f5f59]">{method.id}</span>
                                <span className="text-sm font-medium text-[#2c2c28]">{method.name}</span>
                                {method.generatesTraffic ? (
                                  <span className="rounded border border-[#fde68a] bg-[#fffbeb] px-1.5 py-0.5 text-[10px] text-[#92400e]">
                                    产生流量
                                  </span>
                                ) : null}
                              </span>
                              <span className="mt-1 block text-[11px] leading-relaxed text-[#73736c]">
                                {method.description}
                              </span>
                              <span className="mt-1 block text-[10px] text-[#8c8c85]">
                                语义：{method.semanticLabel}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="bnml-card">
          <div className="bnml-card-header">
            <div>
              <h2 className="bnml-card-title">
                <Settings2 className="h-4 w-4 text-[#f6821f]" />
                测量参数
              </h2>
              <p className="bnml-card-subtitle">控制测试数据大小、采样频率、测速服务器与业务模拟行为</p>
            </div>
          </div>
          <div className="bnml-card-body space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <NumberField
                label="下载文件大小"
                value={Number((draftConfig.downloadSizeBytes / 1024 / 1024).toFixed(2))}
                unit="MB"
                min={0.01}
                max={200}
                step={0.5}
                onChange={(value) =>
                  updateDraftConfig({ downloadSizeBytes: Math.round(value * 1024 * 1024) })
                }
                hint="单次 A01 下载请求的数据量"
              />
              <NumberField
                label="上传文件大小"
                value={Number((draftConfig.uploadSizeBytes / 1024 / 1024).toFixed(2))}
                unit="MB"
                min={0.01}
                max={300}
                step={0.5}
                onChange={(value) =>
                  updateDraftConfig({ uploadSizeBytes: Math.round(value * 1024 * 1024) })
                }
                hint="A02 主动上传与 P03 降级随机数据大小"
              />
              <NumberField
                label="实验持续时间"
                value={Number((draftConfig.durationMs / 1000).toFixed(1))}
                unit="秒"
                min={5}
                max={3600}
                step={5}
                onChange={(value) => updateDraftConfig({ durationMs: Math.round(value * 1000) })}
                hint="顺序执行时平均分配给各主动方法"
              />
              <NumberField
                label="主动测速采样间隔"
                value={draftConfig.samplingIntervalMs}
                unit="ms"
                min={100}
                max={10000}
                step={100}
                onChange={(value) => updateDraftConfig({ samplingIntervalMs: value })}
                hint="窗口吞吐量采样与请求间隔"
              />
              <NumberField
                label="RTT 测量间隔"
                value={draftConfig.rttIntervalMs}
                unit="ms"
                min={200}
                max={60000}
                step={100}
                onChange={(value) => updateDraftConfig({ rttIntervalMs: value })}
                hint="A03 周期发送轻量 HTTP 请求"
              />
              <NumberField
                label="网络信息采样间隔"
                value={draftConfig.networkInfoPollIntervalMs}
                unit="ms"
                min={1000}
                max={60000}
                step={500}
                onChange={(value) => updateDraftConfig({ networkInfoPollIntervalMs: value })}
                hint="N01 / N02 定期记录间隔"
              />
              <NumberField
                label="Cloudflare 最长测试时间"
                value={Number((draftConfig.cloudflareTestDurationMs / 1000).toFixed(1))}
                unit="秒"
                min={5}
                max={300}
                step={5}
                onChange={(value) =>
                  updateDraftConfig({ cloudflareTestDurationMs: Math.round(value * 1000) })
                }
                hint="传给 SDK 的 abortTestDuration"
              />
              <NumberField
                label="业务上传间隔"
                value={draftConfig.businessUploadIntervalMs}
                unit="ms"
                min={500}
                max={60000}
                step={500}
                onChange={(value) => updateDraftConfig({ businessUploadIntervalMs: value })}
                hint="P03 两次模拟上传之间的等待"
              />
              <NumberField
                label="上传停滞阈值"
                value={draftConfig.stallThresholdMs}
                unit="ms"
                min={500}
                max={30000}
                step={500}
                onChange={(value) => updateDraftConfig({ stallThresholdMs: value })}
                hint="超过该时间无进度视为上传停滞"
              />
              <label className="block sm:col-span-2">
                <span className="bnml-label">测速服务器地址</span>
                <input
                  type="text"
                  className="bnml-input"
                  value={draftConfig.serverBaseUrl}
                  placeholder="留空使用当前站点（开发环境经 Vite 代理到 http://localhost:8787）"
                  onChange={(event) => updateDraftConfig({ serverBaseUrl: event.target.value })}
                />
                <span className="mt-1 block text-[11px] text-[#8c8c85]">
                  跨域部署时可填写完整地址，例如 http://localhost:8787；服务端已开启 CORS
                </span>
              </label>
            </div>

            <div className="grid gap-2.5">
              <ToggleField
                label="启用 Cloudflare Speed Test（C01）"
                checked={draftConfig.enableCloudflare}
                onChange={setCloudflareEnabled}
                description="使用 @cloudflare/speedtest 访问 Cloudflare Edge 节点，会产生外部流量并受网络路径影响"
              />
              <ToggleField
                label="启用业务上传模拟（P03）"
                checked={draftConfig.enableBusinessSimulation}
                onChange={setBusinessSimulationEnabled}
                description="模拟真实业务文件上传并观察上传速度、停滞与中断"
              />
              <ToggleField
                label="P03 优先使用 WebM Blob"
                checked={draftConfig.useWebmBlob}
                onChange={(checked) => updateDraftConfig({ useWebmBlob: checked })}
                description="通过 canvas + MediaRecorder 生成短视频 WebM Blob；不支持时自动降级为随机二进制数据"
              />
            </div>

            <div className="rounded-lg border border-[#e3e3df] bg-[#fafaf9] px-4 py-3 text-[11px] leading-relaxed text-[#73736c]">
              当前配置摘要：下载 {formatMetricValue(draftConfig.downloadSizeBytes / 1024 / 1024, 'MB')} ·
              上传 {formatMetricValue(draftConfig.uploadSizeBytes / 1024 / 1024, 'MB')} · 持续{' '}
              {formatDuration(draftConfig.durationMs)} · 采样 {draftConfig.samplingIntervalMs} ms ·
              测速服务 {draftConfig.serverBaseUrl || '当前站点（/api 代理）'}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
