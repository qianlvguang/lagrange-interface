import React from 'react';
import { Image as ImageIcon, ShieldCheck } from 'lucide-react';
import { useLagrange } from '../../context/LagrangeContext';
import { AssetHubView } from './AssetHubView';
import { GenAuditView } from './GenAuditView';

export const AssetsAuditView: React.FC = () => {
  const { assetsAuditTab, setAssetsAuditTab, assets, samples } = useLagrange();

  const pendingAuditCount = samples.filter((s) => s.status === 'pending').length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="glass-pill p-1 rounded-2xl inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => setAssetsAuditTab('assets')}
            className={`px-4 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition-colors ${
              assetsAuditTab === 'assets'
                ? 'bg-[#1C1B18] text-white shadow-sm'
                : 'text-[#5F5C55] hover:text-[#1C1B18]'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            图片挂载资产池
            <span className="font-mono text-[10px] opacity-80">{assets.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setAssetsAuditTab('audit')}
            className={`px-4 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition-colors ${
              assetsAuditTab === 'audit'
                ? 'bg-[#1C1B18] text-white shadow-sm'
                : 'text-[#5F5C55] hover:text-[#1C1B18]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            生图产出审计
            {pendingAuditCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#D97757] text-white font-mono text-[10px]">
                {pendingAuditCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {assetsAuditTab === 'assets' ? <AssetHubView /> : <GenAuditView />}
    </div>
  );
};
