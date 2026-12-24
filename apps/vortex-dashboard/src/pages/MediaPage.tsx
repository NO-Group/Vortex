import { useState, useCallback } from 'react';
import { api } from '../lib/api.js';

interface Transformation {
  id: string;
  key: string;
  operation: string;
  params: Record<string, unknown>;
  outputKey: string;
  status: string;
  webhookStatus: string | null;
  createdAt: string;
}

export function MediaPage() {
  const [key, setKey] = useState('');
  const [totalChunks, setTotalChunks] = useState(3);
  const [uploadId, setUploadId] = useState('');
  const [chunkProgress, setChunkProgress] = useState(0);
  const [uploadResult, setUploadResult] = useState('');

  const [transformKey, setTransformKey] = useState('');
  const [transformOp, setTransformOp] = useState('resize');
  const [transformParams, setTransformParams] = useState('{"width": 800, "height": 600}');
  const [transforms, setTransforms] = useState<Transformation[]>([]);
  const [bulkKeys, setBulkKeys] = useState('');
  const [bulkResult, setBulkResult] = useState('');

  const initUpload = useCallback(async () => {
    try {
      const res = await api.post<{ uploadId: string }>('/v1/storage/chunked/init', {
        key, totalChunks, contentType: 'application/octet-stream',
      });
      setUploadId(res.uploadId);
      setChunkProgress(0);
      setUploadResult('Upload session created. Upload chunks then complete.');
    } catch (e) {
      setUploadResult(`✗ ${(e as Error).message}`);
    }
  }, [api, key, totalChunks]);

  const completeUpload = useCallback(async () => {
    try {
      const res = await api.post<{ object: { key: string; size: number } }>('/v1/storage/chunked/complete', { uploadId });
      setUploadResult(`✓ Upload complete: ${res.object.key} (${res.object.size} bytes)`);
      setUploadId('');
      setChunkProgress(0);
    } catch (e) {
      setUploadResult(`✗ ${(e as Error).message}`);
    }
  }, [api, uploadId]);

  const requestTransform = useCallback(async () => {
    try {
      const params = JSON.parse(transformParams);
      const res = await api.post<{ id: string; key: string; operation: string; params: Record<string, unknown>; outputKey: string; status: string; createdAt: string }>('/v1/storage/transformations', {
        key: transformKey, operation: transformOp, params,
      });
      setTransforms((prev) => [{
        id: res.id, key: res.key, operation: res.operation, params: res.params,
        outputKey: res.outputKey, status: res.status, webhookStatus: null,
        createdAt: res.createdAt,
      }, ...prev]);
    } catch (e) {
      setBulkResult(`✗ ${(e as Error).message}`);
    }
  }, [api, transformKey, transformOp, transformParams]);

  const loadTransforms = useCallback(async () => {
    try {
      const res = await api.get<{ transformations: Transformation[] }>('/v1/storage/transformations');
      setTransforms(res.transformations);
    } catch { /* ignore */ }
  }, [api]);

  const bulkDelete = useCallback(async () => {
    try {
      const keys = bulkKeys.split('\n').map((k) => k.trim()).filter(Boolean);
      const res = await api.post<{ deleted: string[]; failed: { key: string; error: string }[] }>('/v1/storage/bulk-delete', { keys });
      setBulkResult(`Deleted ${res.deleted.length} objects, ${res.failed.length} failed`);
      loadTransforms();
    } catch (e) {
      setBulkResult(`✗ ${(e as Error).message}`);
    }
  }, [api, bulkKeys]);

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-primary">Media & Storage</h1>
        <p className="text-sm text-muted">Chunked uploads, bulk deletion, and media transformations</p>
      </div>

      {/* Chunked Upload */}
      <div className="glass p-5">
        <h2 className="text-sm font-semibold text-primary">Chunked Upload</h2>
        <p className="text-xs text-muted">Multipart upload for large files — init, upload chunks, complete</p>
        <div className="mt-4 grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <label className="text-xs text-muted">Object Key</label>
            <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="uploads/video.mp4" className="mt-1 w-full input-vortex px-3 py-2.5 text-sm text-primary" />
          </div>
          <div>
            <label className="text-xs text-muted">Total Chunks</label>
            <input type="number" value={totalChunks} onChange={(e) => setTotalChunks(parseInt(e.target.value) || 1)} min={1} max={1000} className="mt-1 w-full input-vortex px-3 py-2.5 text-sm text-primary" />
          </div>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <button onClick={initUpload} className="rounded-lg bg-spectrum-cyan/20 px-4 py-2.5 text-sm font-medium text-[var(--focus)] transition hover:bg-spectrum-cyan/30">
            Init Upload
          </button>
          {uploadId && (
            <button onClick={completeUpload} className="rounded-lg border border-glass px-4 py-2.5 text-sm text-secondary hover:border-glass transition">
              Complete Upload
            </button>
          )}
        </div>
        {uploadId && (
          <div className="mt-3 rounded-lg border border-glass bg-canvas-soft p-3">
            <p className="font-mono text-xs text-muted">Upload ID: {uploadId}</p>
            <div className="mt-2 h-2 rounded-full bg-canvas-soft">
              <div className="h-full rounded-full bg-spectrum-cyan/50 transition-all" style={{ width: `${(chunkProgress / totalChunks) * 100}%` }} />
            </div>
            <p className="mt-1 text-xs text-muted">{chunkProgress}/{totalChunks} chunks received</p>
          </div>
        )}
        {uploadResult && <p className="mt-2 font-mono text-xs text-muted">{uploadResult}</p>}
      </div>

      {/* Bulk Delete */}
      <div className="glass p-5">
        <h2 className="text-sm font-semibold text-primary">Bulk Delete</h2>
        <p className="text-xs text-muted">Delete multiple objects at once (one key per line)</p>
        <textarea
          value={bulkKeys}
          onChange={(e) => setBulkKeys(e.target.value)}
          rows={4}
          placeholder="uploads/file1.mp4\nuploads/file2.png\nuploads/file3.jpg"
          className="mt-3 w-full input-vortex px-3 py-2 font-mono text-xs text-secondary"
        />
        <button onClick={bulkDelete} className="mt-3 rounded-lg border border-spectrum-coral/30 bg-spectrum-coral/10 px-4 py-2.5 text-sm font-medium text-spectrum-coral transition hover:bg-spectrum-coral/20">
          Delete Objects
        </button>
        {bulkResult && <p className="mt-2 font-mono text-xs text-muted">{bulkResult}</p>}
      </div>

      {/* Transformations */}
      <div className="glass p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-primary">Media Transformations</h2>
          <button onClick={loadTransforms} className="text-xs text-[var(--focus)] hover:underline">Refresh</button>
        </div>
        <p className="text-xs text-muted">Request image/video transformations (resize, crop, format, quality, rotate)</p>
        <div className="mt-4 grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <label className="text-xs text-muted">Source Key</label>
            <input value={transformKey} onChange={(e) => setTransformKey(e.target.value)} placeholder="uploads/photo.jpg" className="mt-1 w-full input-vortex px-3 py-2.5 text-sm text-primary" />
          </div>
          <div>
            <label className="text-xs text-muted">Operation</label>
            <select value={transformOp} onChange={(e) => setTransformOp(e.target.value)} className="mt-1 w-full input-vortex px-3 py-2.5 text-sm text-primary">
              <option value="resize">Resize</option>
              <option value="crop">Crop</option>
              <option value="format">Format</option>
              <option value="quality">Quality</option>
              <option value="rotate">Rotate</option>
            </select>
          </div>
          <div className="col-span-3">
            <label className="text-xs text-muted">Params (JSON)</label>
            <textarea value={transformParams} onChange={(e) => setTransformParams(e.target.value)} rows={2} className="mt-1 w-full input-vortex px-3 py-2 font-mono text-xs text-secondary" />
          </div>
        </div>
        <button onClick={requestTransform} className="mt-3 rounded-lg bg-spectrum-cyan/20 px-4 py-2.5 text-sm font-medium text-[var(--focus)] transition hover:bg-spectrum-cyan/30">
          Request Transformation
        </button>
        {transforms.length > 0 && (
          <div className="mt-4 space-y-2">
            {transforms.map((t) => (
              <div key={t.id} className="flex items-center justify-between rounded-lg border border-glass bg-canvas-soft px-3 py-2">
                <div>
                  <span className="text-sm text-primary">{t.operation}</span>
                  <span className="ml-2 font-mono text-xs text-muted">{t.key} → {t.outputKey}</span>
                </div>
                <span className={`rounded-full px-2 py-0.5 text-xs ${t.status === 'completed' ? 'bg-green-500/20 text-green-400' : 'bg-yellow-500/20 text-yellow-400'}`}>
                  {t.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
