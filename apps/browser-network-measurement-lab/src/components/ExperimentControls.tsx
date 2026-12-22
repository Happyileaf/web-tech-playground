import { Pause, Play, RotateCcw, Square } from 'lucide-react';
import { useExperimentStore } from '../stores/experiment-store';
import { EXECUTION_MODE_LABELS } from '../utils/format';
import { StatusBadge } from './StatusBadge';

export const ExperimentControls = () => {
  const experiment = useExperimentStore((state) => state.experiment);
  const experimentStatus = useExperimentStore((state) => state.experimentStatus);
  const draftConfig = useExperimentStore((state) => state.draftConfig);
  const startExperiment = useExperimentStore((state) => state.startExperiment);
  const pauseExperiment = useExperimentStore((state) => state.pauseExperiment);
  const resumeExperiment = useExperimentStore((state) => state.resumeExperiment);
  const stopExperiment = useExperimentStore((state) => state.stopExperiment);
  const resetCurrentData = useExperimentStore((state) => state.resetCurrentData);

  const isRunning = experimentStatus === 'running';
  const isPaused = experimentStatus === 'paused';
  const isActive = isRunning || isPaused;
  const canStart = !isActive && draftConfig.selectedMethodIds.length > 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="bnml-btn bnml-btn-primary"
          disabled={!canStart}
          onClick={() => {
            void startExperiment();
          }}
        >
          <Play className="h-4 w-4" />
          {experiment && !isActive ? '开始新实验' : '开始实验'}
        </button>
        <button
          type="button"
          className="bnml-btn bnml-btn-amber"
          disabled={!isRunning}
          onClick={pauseExperiment}
        >
          <Pause className="h-4 w-4" />
          暂停
        </button>
        <button
          type="button"
          className="bnml-btn bnml-btn-emerald"
          disabled={!isPaused}
          onClick={resumeExperiment}
        >
          <Play className="h-4 w-4" />
          恢复
        </button>
        <button
          type="button"
          className="bnml-btn bnml-btn-rose"
          disabled={!isActive}
          onClick={stopExperiment}
        >
          <Square className="h-4 w-4" />
          停止
        </button>
        <button
          type="button"
          className="bnml-btn bnml-btn-ghost"
          disabled={!experiment && experimentStatus === 'idle'}
          onClick={resetCurrentData}
        >
          <RotateCcw className="h-4 w-4" />
          重置数据
        </button>
      </div>

      {experiment ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#73736c]">
          <span className="flex items-center gap-2 text-[#4a4a45]">
            <span className="max-w-[260px] truncate font-medium">{experiment.name}</span>
            <StatusBadge status={experimentStatus} />
          </span>
          <span>执行模式：{EXECUTION_MODE_LABELS[experiment.executionMode]}</span>
          <span>参与方法：{experiment.config.selectedMethodIds.length} 个</span>
          <span>测速服务：{experiment.config.serverBaseUrl || '当前站点（/api 代理）'}</span>
        </div>
      ) : (
        <p className="text-xs text-[#73736c]">
          当前尚未开始实验，将使用「实验配置」页面中的配置启动测量。
        </p>
      )}
    </div>
  );
};
