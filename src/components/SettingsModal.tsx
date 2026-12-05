import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { ApiSettings } from '../data/liveDataClient';

interface SettingsModalProps {
  settings: ApiSettings;
  simAlpha: number;
  isSimulation: boolean;
  onSaveSettings: (next: ApiSettings) => void;
  onEnterSimulation: (alpha: number) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  simAlpha,
  isSimulation,
  onSaveSettings,
  onEnterSimulation,
  onClose,
}) => {
  const [apiKey, setApiKey] = useState(settings.coingeckoApiKey);
  const [tier, setTier] = useState<ApiSettings['coingeckoTier']>(settings.coingeckoTier);
  const [rpcUrl, setRpcUrl] = useState(settings.solanaRpcUrl);
  const [alpha, setAlpha] = useState(simAlpha);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Data Source and Simulation Settings">
      <div className="modal-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}>API Keys, Solana RPC & Sandbox</h2>
          <button type="button" className="btn" onClick={onClose} aria-label="Close settings">
            <X size={15} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <label className="field-label" htmlFor="cg-tier">CoinGecko API Tier</label>
            <select
              id="cg-tier"
              className="input-well"
              style={{ width: '100%' }}
              value={tier}
              onChange={(e) => setTier(e.target.value as ApiSettings['coingeckoTier'])}
            >
              <option value="public">Public Keyless Tier (spaced pacing)</option>
              <option value="demo">Demo API Key (x-cg-demo-api-key)</option>
              <option value="pro">Pro / Analyst API Key (x-cg-pro-api-key)</option>
            </select>
          </div>

          <div>
            <label className="field-label" htmlFor="cg-key">Optional CoinGecko API Key (stored in session only)</label>
            <input
              id="cg-key"
              type="password"
              className="input-well mono"
              style={{ width: '100%' }}
              placeholder="Optional Demo or Pro key…"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
          </div>

          <div>
            <label className="field-label" htmlFor="sol-rpc">Solana Mainnet JSON-RPC Endpoint</label>
            <input
              id="sol-rpc"
              type="text"
              className="input-well mono"
              style={{ width: '100%' }}
              value={rpcUrl}
              onChange={(e) => setRpcUrl(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onSaveSettings({
                  coingeckoApiKey: apiKey.trim(),
                  coingeckoTier: tier,
                  solanaRpcUrl: rpcUrl.trim() || 'https://solana-rpc.publicnode.com',
                });
                onClose();
              }}
            >
              Save & Apply Endpoints
            </button>
          </div>

          <div style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: '12px' }}>
            <div style={{ fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
              Deterministic Mathematical Sandbox (Offline)
            </div>
            <div style={{ fontSize: '12px', color: 'var(--ink-muted)', marginBottom: '8px' }}>
              Test Lorenz/Gini sensitivity under synthetic Pareto power-law exponent α. Explicitly badged as{' '}
              <strong>DETERMINISTIC SIMULATION ONLY</strong>.
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
              <span className="mono" style={{ fontSize: '12px' }}>α = {alpha.toFixed(2)}</span>
              <input
                type="range"
                min={0.8}
                max={2.2}
                step={0.05}
                value={alpha}
                onChange={(e) => setAlpha(Number(e.target.value))}
                style={{ flex: 1 }}
              />
            </div>
            <button
              type="button"
              className="btn btn-amber"
              style={{ width: '100%' }}
              onClick={() => {
                onEnterSimulation(alpha);
                onClose();
              }}
            >
              {isSimulation ? 'Update Synthetic Pareto Model' : 'Enter Deterministic Simulation Sandbox'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
