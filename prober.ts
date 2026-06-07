/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useState, useEffect, useRef } from 'react';
import { Download, Link, Zap, CheckCircle, XCircle, StopCircle, RefreshCw } from 'lucide-react';
import { Logo } from './components/Logo';

export default function App() {
  const [stage, setStage] = useState<'EXTRACT' | 'SCAN' | 'CONFIG'>('EXTRACT');
  const abortControllerRef = useRef<AbortController | null>(null);
  
  // Extractor state
  const [rawData, setRawData] = useState('');
  const [extractedIps, setExtractedIps] = useState<string[]>([]);
  const [files, setFiles] = useState<File[]>([]);

  // Config state
  const [vlessLink, setVlessLink] = useState('');
  const [portsInput, setPortsInput] = useState('443');
  const [generatedConfigs, setGeneratedConfigs] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [scannedIps, setScannedIps] = useState<{ ip: string; success: boolean; colo?: string }[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [concurrency, setConcurrency] = useState('10');
  const [totalCount, setTotalCount] = useState('50');
  const [scanTimeout, setScanTimeout] = useState('1000');

  const [targetScanCount, setTargetScanCount] = useState(0);

  // Use extracted or scanned IPs
  const [ipsToUseText, setIpsToUseText] = useState('');
  const [totalIps, setTotalIps] = useState(0);

  useEffect(() => {
    if (!isScanning) {
        // If it was scanning, ensure we show 100% when done
        if (scanProgress > 0 && scanProgress < 100) {
            setScanProgress(100);
        }
    }
  }, [isScanning, scanProgress]);

  useEffect(() => {
    fetch('/api/get-total-ips', {method: 'POST'})
    .then(r => r.json())
    .then(d => setTotalIps(d.count));
  }, []);

  const extractData = () => {
    if (!rawData.trim()) {
      setError('Please paste data or upload files first.');
      return;
    }
    const lines = rawData.split('\n');
    const newIps = new Set<string>();
    const ipRegex = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
    lines.forEach(line => {
      const matches = line.match(ipRegex);
      if (matches) matches.forEach(ip => newIps.add(ip));
    });
    setExtractedIps(Array.from(newIps));
    setError('');
  };

  const resetScan = () => {
    setExtractedIps([]);
    setRawData('');
    setScannedIps([]);
    setScanProgress(0);
    setTargetScanCount(0);
    setTotalCount('50');
    setError('');
  };

  const startScan = async () => {
    setIsScanning(true);
    setScannedIps([]);
    setError('');
    setScanProgress(0);
    abortControllerRef.current = new AbortController();
    
    try {
      const concurrencyInt = parseInt(concurrency, 10);
      const totalInt = parseInt(totalCount, 10);
      const scanCount = extractedIps.length > 0 ? Math.min(extractedIps.length, totalInt) : totalInt;
      setTargetScanCount(scanCount);
      
      // Determine target IPs
      let ipsToScan = extractedIps.length > 0 ? extractedIps.slice(0, scanCount) : [];
      if (ipsToScan.length === 0) {
          const r = await fetch(`/api/random-ips?count=${scanCount}`, { signal: abortControllerRef.current.signal });
          if (!r.ok) throw new Error('Could not fetch IPs to scan');
          const data = await r.json();
          ipsToScan = data.ips;
      }

      let count = 0;
      const { default: pLimit } = await import('p-limit');
      const limit = pLimit(concurrencyInt);
      const timeoutInt = parseInt(scanTimeout, 10);

      const tasks = ipsToScan.map((ip) => limit(async () => {
          if (abortControllerRef.current?.signal.aborted) return;
          try {
              const res = await fetch('/api/scan-ip', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ ip, timeout: timeoutInt }),
                  signal: abortControllerRef.current?.signal
              });
              if (!res.ok) return;
              const result = await res.json();
              
              if (abortControllerRef.current?.signal.aborted) return;
              
              setScannedIps(prev => [...prev, { ip: result.ip, success: result.success || false, colo: result.colo }]);
          } catch (e) {
              // Ignore abort errors
          } finally {
              count++;
              if (!abortControllerRef.current?.signal.aborted) {
                  setScanProgress(Math.min(100, Math.round((count / scanCount) * 100)));
              }
          }
      }));

      await Promise.all(tasks);
    } catch (e: any) {
        if (e.name !== 'AbortError') {
            setError('Failed to scan: ' + e.message);
        }
    } finally {
      if (abortControllerRef.current?.signal.aborted) {
          setError('Scan stopped');
      }
      setScanProgress(100);
      setIsScanning(false);
    }
  };

  const stopScan = () => {
    abortControllerRef.current?.abort();
    setIsScanning(false);
    setScanProgress(100);
    setError('Scan stopped');
  };

  const generateConfigs = () => {
    if (!vlessLink.startsWith('vless://')) {
      setError('Invalid VLESS link');
      return;
    }

    const regex = /vless:\/\/([^@]+)@([^:]+):(\d+)([^#]*)(#.*)?/;
    const match = vlessLink.match(regex);
    if (!match) {
      setError('Could not parse VLESS link');
      return;
    }

    const [_, userInfo, , , query, name] = match;
    const ports = portsInput ? portsInput.split(',').map(p => p.trim()) : ['443'];
    
    const ipList = ipsToUseText.split(/[\n,]+/).map(s => s.trim()).filter(Boolean);
    if (ipList.length === 0) {
      setError('Please provide at least one IP');
      return;
    }

    const newConfigs: string[] = [];
    for (const ipPort of ipList) {
      const [ip] = ipPort.split(':');
      for (const port of ports) {
        const newLink = `vless://${userInfo}@${ip}:${port}${query || ''}${name || ''}`;
        newConfigs.push(newLink);
      }
    }
    setGeneratedConfigs(newConfigs);
    setError('');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-8 font-sans">
      <div className="max-w-4xl mx-auto">
        <header className="mb-8 text-center space-y-3">
            <Logo />
            <h1 className="text-4xl font-extrabold tracking-tight text-white mb-2">VLESS Pro Tool</h1>
            <p className="text-slate-400 text-lg">Professional Scanner & Config Generator.</p>
            {totalIps > 0 && (
                <div className="inline-block bg-slate-900 border border-slate-700 text-indigo-300 font-mono text-sm px-4 py-2 rounded-full">
                    Total Akamai IPs Available: {totalIps.toLocaleString()}
                </div>
            )}
        </header>

        <div className="bg-slate-900 rounded-2xl shadow-xl border border-slate-800 overflow-hidden">
          <div className="flex border-b border-slate-800">
            <button onClick={() => { setStage('EXTRACT'); setError(''); }} className={`flex-1 flex gap-2 justify-center py-4 font-semibold ${stage === 'EXTRACT' ? 'bg-slate-800 text-indigo-400 border-b-2 border-indigo-500' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200' }`}>Extract</button>
            <button onClick={() => { setStage('SCAN'); setError(''); }} className={`flex-1 flex gap-2 justify-center py-4 font-semibold ${stage === 'SCAN' ? 'bg-slate-800 text-indigo-400 border-b-2 border-indigo-500' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200' }`}>Scan</button>
            <button onClick={() => { setStage('CONFIG'); setError(''); }} className={`flex-1 flex gap-2 justify-center py-4 font-semibold ${stage === 'CONFIG' ? 'bg-slate-800 text-indigo-400 border-b-2 border-indigo-500' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200' }`}>Generate</button>
          </div>

          <div className="p-6 md:p-8">
            {stage === 'EXTRACT' && (
              <div className="space-y-6">
                <textarea className="w-full h-40 p-3 bg-slate-950 border border-slate-700 text-slate-200 rounded-xl" value={rawData} onChange={(e) => setRawData(e.target.value)} placeholder="Paste data directly here..."/>
                {extractedIps.length > 0 && (
                  <div className="text-center text-sm font-semibold text-indigo-300 bg-slate-800 p-2 rounded-lg border border-slate-700">
                    Extracted Unique IPs: {extractedIps.length}
                  </div>
                )}
                
                <div className="border-2 border-dashed border-slate-700 rounded-xl p-6 text-center hover:bg-slate-800 cursor-pointer relative">
                    <input type="file" multiple accept=".txt" onChange={(e) => {
                        const newFiles = Array.from(e.target.files || []);
                        const updatedFiles = [...files, ...newFiles];
                        setFiles(updatedFiles);
                        // Process files
                        newFiles.forEach(file => {
                            const reader = new FileReader();
                            reader.onload = (e) => setRawData(prev => prev + '\n' + e.target?.result);
                            reader.readAsText(file);
                        });
                    }} className="absolute inset-0 opacity-0 cursor-pointer"/>
                    <div className="text-slate-300 font-semibold">Drop or Click to upload text files</div>
                    <div className="text-sm text-slate-500">Supported: .txt</div>
                </div>

                {files.length > 0 && (
                    <div className="space-y-2">
                        {files.map((file, i) => (
                            <div key={i} className="flex justify-between items-center p-3 bg-slate-800 rounded-lg border border-slate-700">
                                <span className="text-sm truncate">{file.name}</span>
                                <button onClick={() => {
                                    const updatedFiles = files.filter((_, idx) => idx !== i);
                                    setFiles(updatedFiles);
                                }} className="text-red-400 text-xs font-bold">Remove</button>
                            </div>
                        ))}
                    </div>
                )}
                
                {error && <div className="text-red-400 bg-red-950/50 p-3 rounded-lg text-sm border border-red-900">{error}</div>}
                <button onClick={extractData} className="w-full bg-indigo-600 text-white py-3 rounded-xl font-bold hover:bg-indigo-700">Extract IPs{extractedIps.length > 0 ? ` (${extractedIps.length})` : ''}</button>
                {extractedIps.length > 0 && (
                    <div className="flex flex-col sm:flex-row gap-4 mt-4">
                        <button onClick={() => { 
                            setTotalCount(extractedIps.length.toString());
                            setStage('SCAN'); 
                        }} className="flex-1 bg-sky-600 text-white py-3 rounded-xl font-bold hover:bg-sky-700">Scan Extracted IPs</button>
                        <button onClick={() => { setIpsToUseText(extractedIps.join('\n')); setStage('CONFIG'); }} className="flex-1 bg-emerald-600 text-white py-3 rounded-xl font-bold hover:bg-emerald-700">Generate Directly</button>
                    </div>
                )}
              </div>
            )}
            {stage === 'SCAN' && (
              <div className="space-y-6">
                <div className="grid grid-cols-3 gap-4">
                  <div className="space-y-1"><label className="text-sm font-semibold text-slate-300">Concurrency</label><input type="number" value={concurrency} onChange={(e) => setConcurrency(e.target.value)} className="w-full p-2.5 bg-slate-950 border border-slate-700 text-slate-200 rounded-lg"/></div>
                  <div className="space-y-1"><label className="text-sm font-semibold text-slate-300">Total</label><input type="number" value={totalCount} onChange={(e) => setTotalCount(e.target.value)} className="w-full p-2.5 bg-slate-950 border border-slate-700 text-slate-200 rounded-lg"/></div>
                  <div className="space-y-1"><label className="text-sm font-semibold text-slate-300">Timeout</label><input type="number" value={scanTimeout} onChange={(e) => setScanTimeout(e.target.value)} className="w-full p-2.5 bg-slate-950 border border-slate-700 text-slate-200 rounded-lg"/></div>
                </div>
                {error && <div className="text-red-400 bg-red-950/50 p-3 rounded-lg text-sm border border-red-900">{error}</div>}
                
                <div className="flex gap-4">
                    {!isScanning ? (
                        <button onClick={startScan} className="flex-1 bg-indigo-600 text-white p-3 rounded-xl font-bold hover:bg-indigo-700 flex items-center justify-center gap-2"><Zap/> Start Scan</button>
                    ) : (
                        <button onClick={stopScan} className="flex-1 bg-red-600 text-white p-3 rounded-xl font-bold hover:bg-red-700 flex items-center justify-center gap-2"><StopCircle/> Stop Scan</button>
                    )}
                    <button onClick={resetScan} className="bg-slate-800 text-slate-300 p-3 rounded-xl font-bold hover:bg-slate-700 flex items-center justify-center px-4 md:px-6 disabled:opacity-50 disabled:cursor-not-allowed" disabled={isScanning} title="Reset Scan & Source to Default"><RefreshCw className="w-5 h-5"/></button>
                </div>
                {isScanning && (
                    <div className="w-full bg-slate-800 rounded-full h-3 relative">
                      <div className="bg-indigo-500 h-3 rounded-full transition-all duration-300" style={{ width: `${scanProgress}%` }}></div>
                      <div className="flex justify-between text-xs text-slate-400 mt-2 font-medium">
                        <span>{scannedIps.length} / {targetScanCount} IPs Scanned</span>
                        <span>{Math.round(scanProgress)}%</span>
                      </div>
                    </div>
                )}
                <button onClick={() => { setIpsToUseText(scannedIps.filter(s => s.success).map(s => s.ip).join('\n')); setStage('CONFIG'); }} className="w-full bg-emerald-600 text-white py-3 rounded-xl font-bold hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed" disabled={scannedIps.filter(s => s.success).length === 0}>Use Healthy IPs ({scannedIps.filter(s => s.success).length})</button>
                <div className="bg-slate-950 p-4 rounded-xl h-64 overflow-y-auto font-mono text-sm space-y-2 border border-slate-800 shadow-inner">
                  {scannedIps.map((s, i) => (
                    <div key={i} className={`flex items-center gap-3 px-3 py-2 rounded-lg border ${
                        s.success 
                            ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' 
                            : 'bg-red-500/5 border-red-500/10 text-red-400'
                    }`}>
                        {s.success ? <CheckCircle className="w-4 h-4 text-emerald-400"/> : <XCircle className="w-4 h-4 text-red-500"/>}
                        <span className={s.success ? 'font-semibold' : 'text-red-400/80'}>
                            <span className={!s.success ? 'line-through decoration-red-500/50' : ''}>{s.ip}</span> 
                            {s.colo && <span className="opacity-70 text-xs ml-2">[{s.colo}]</span>}
                        </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {stage === 'CONFIG' && (
              <div className="space-y-6">
                <div className="space-y-2">
                  <label className="block text-sm font-semibold text-slate-300">Selected IPs</label>
                  <textarea className="w-full p-3 bg-slate-950 border border-slate-700 text-slate-200 rounded-xl h-40 text-sm font-mono" value={ipsToUseText} onChange={(e) => setIpsToUseText(e.target.value)}/>
                </div>
                <div className="space-y-2">
                  <label className="block text-sm font-semibold text-slate-300">VLESS Link</label>
                  <input type="text" value={vlessLink} onChange={(e) => setVlessLink(e.target.value)} className="w-full p-3 bg-slate-950 border border-slate-700 text-slate-200 rounded-xl" placeholder="vless://..."/>
                </div>
                <div className="space-y-2">
                  <label className="block text-sm font-semibold text-slate-300">Ports</label>
                  <input type="text" value={portsInput} onChange={(e) => setPortsInput(e.target.value)} className="w-full p-3 bg-slate-950 border border-slate-700 text-slate-200 rounded-xl"/>
                </div>
                
                <button onClick={generateConfigs} className="w-full bg-indigo-600 text-white py-3 rounded-xl font-bold hover:bg-indigo-700">Generate</button>
                {error && <div className="text-red-400 bg-red-950/50 p-3 rounded-lg text-sm border border-red-900">{error}</div>}
                
                {generatedConfigs.length > 0 && (
                  <div className="space-y-4">
                    <div className="text-center text-sm font-semibold text-indigo-300 bg-slate-800 p-2 rounded-lg border border-slate-700">
                      Generated Configs: {generatedConfigs.length}
                    </div>
                    <div className="bg-slate-950 text-indigo-300 p-6 rounded-xl h-64 overflow-y-auto text-sm font-mono border border-slate-700">
                       {generatedConfigs.map((c, i) => <div key={i}>{c}</div>)}
                    </div>
                    <button onClick={() => {
                        const blob = new Blob([generatedConfigs.join('\n')], { type: 'text/plain' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url; a.download = 'configs.txt'; a.click(); URL.revokeObjectURL(url);
                    }} className="w-full flex items-center justify-center gap-2 bg-indigo-700 text-white p-3 rounded-xl font-bold hover:bg-indigo-800"><Download className="w-5 h-5"/> Download .txt</button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
