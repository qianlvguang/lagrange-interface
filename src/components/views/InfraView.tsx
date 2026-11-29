import React from 'react';
import { Cpu, PlugZap } from 'lucide-react';
import { useLagrange } from '../../context/LagrangeContext';
import { ApiConfigView } from './ApiConfigView';
import { ModelMonitorView } from './ModelMonitorView';

export const InfraView: React.FC = () => {
  const { infraTab, setInfraTab, models, pipelines } = useLagrange();
  const runningModels = models.filter((m) => m.status === 'running').length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="glass-pill p-1 rounded-2xl inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => setInfraTab('models')}
            className={`px-4 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition-colors ${
              infraTab === 'models'
                ? 'bg-[#1C1B18] text-white shadow-sm'
                : 'text-[#5F5C55] hover:text-[#1C1B18]'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            已部署模型与 RAG 绑定
            <span className="font-mono text-[10px] opacity-80">
              {runningModels}/{models.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setInfraTab('api')}
            className={`px-4 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition-colors ${
              infraTab === 'api'
                ? 'bg-[#1C1B18] text-white shadow-sm'
                : 'text-[#5F5C55] hover:text-[#1C1B18]'
            }`}
          >
            <PlugZap className="w-3.5 h-3.5" />
            管线端点与接口契约
            <span className="font-mono text-[10px] opacity-80">{pipelines.length}</span>
          </button>
        </div>
      </div>

      {infraTab === 'models' ? <ModelMonitorView /> : <ApiConfigView />}
    </div>
  );
};
