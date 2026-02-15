'use client';

import { useState, useRef, useEffect } from 'react';
import { Send, Settings, Zap, Eye, AlertTriangle, X, Key, RotateCcw, Brain } from 'lucide-react';
import { buildSystemPrompt, PHASE_DESCRIPTIONS } from '@/lib/triloop-prompts';
import { parseRoleEmergence, extractLearningMarkers, RoleEmergence, Wound, Scar, Memory, TinyScARLog, getRoleStats } from '@/lib/role-emergence';

type Phase = 'explore' | 'reflect' | 'realize';
type Message = {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: Date;
  phase?: Phase;
  roleEmergence?: Partial<RoleEmergence>;
};

export default function TriLoopPlayground() {
  // State
  const [apiKey, setApiKey] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [currentPhase, setCurrentPhase] = useState<Phase>('explore');
  const [antagonistMode, setAntagonistMode] = useState(false);
  const [showRoleDebug, setShowRoleDebug] = useState(true);
  const [showLearning, setShowLearning] = useState(false);
  const [learningLog, setLearningLog] = useState<TinyScARLog>({ wounds: [], scars: [], memories: [] });
  const [roleEvents, setRoleEvents] = useState<Partial<RoleEmergence>[]>([]);
  const [model, setModel] = useState('anthropic/claude-sonnet-4-5');
  
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Load from localStorage
  useEffect(() => {
    const savedKey = localStorage.getItem('triloop-api-key');
    const savedModel = localStorage.getItem('triloop-model');
    const savedLearning = localStorage.getItem('triloop-learning');
    if (savedKey) setApiKey(savedKey);
    if (savedModel) setModel(savedModel);
    if (savedLearning) {
      try {
        setLearningLog(JSON.parse(savedLearning));
      } catch (e) {}
    }
  }, []);

  // Save to localStorage
  useEffect(() => {
    if (apiKey) localStorage.setItem('triloop-api-key', apiKey);
  }, [apiKey]);

  useEffect(() => {
    if (model) localStorage.setItem('triloop-model', model);
  }, [model]);

  useEffect(() => {
    localStorage.setItem('triloop-learning', JSON.stringify(learningLog));
  }, [learningLog]);

  // Auto-scroll
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Detect phase from AI response
  const detectPhase = (content: string): Phase | null => {
    const lower = content.toLowerCase();
    if (lower.includes('[shifting to reflect]') || lower.includes('[moving to reflect]')) return 'reflect';
    if (lower.includes('[shifting to realize]') || lower.includes('[moving to realize]')) return 'realize';
    if (lower.includes('[shifting to explore]') || lower.includes('[moving to explore]')) return 'explore';
    return null;
  };

  // Send message
  const sendMessage = async () => {
    if (!input.trim() || !apiKey || isLoading) return;

    const userMessage: Message = {
      role: 'user',
      content: input.trim(),
      timestamp: new Date(),
      phase: currentPhase
    };

    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);

    try {
      const systemPrompt = buildSystemPrompt({
        antagonistMode,
        includeTinyScar: true,
        trackRoleEmergence: true
      });

      const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'HTTP-Referer': window.location.origin,
          'X-Title': 'TriLoop Playground'
        },
        body: JSON.stringify({
          model: model,
          messages: [
            { role: 'system', content: systemPrompt },
            ...messages.map(m => ({ role: m.role, content: m.content })),
            { role: 'user', content: userMessage.content }
          ],
          temperature: 0.7,
          max_tokens: 2000
        })
      });

      if (!response.ok) {
        throw new Error(`API error: ${response.status}`);
      }

      const data = await response.json();
      const rawContent = data.choices[0]?.message?.content || 'No response';

      // Parse role emergence metadata
      const { metadata: roleMetadata, cleanResponse } = parseRoleEmergence(rawContent);
      
      // Extract learning markers (wounds, scars, memories)
      const learningMarkers = extractLearningMarkers(rawContent, currentPhase);
      
      // Update learning log
      if (learningMarkers.wound) {
        setLearningLog(prev => ({ ...prev, wounds: [...prev.wounds, learningMarkers.wound as Wound] }));
      }
      if (learningMarkers.scar) {
        setLearningLog(prev => ({ 
          ...prev, 
          scars: [...prev.scars, { ...learningMarkers.scar, wounds: [], firstSeen: Date.now() } as Scar] 
        }));
      }
      if (learningMarkers.memory) {
        setLearningLog(prev => ({ 
          ...prev, 
          memories: [...prev.memories, { ...learningMarkers.memory, derivedFrom: [] } as Memory] 
        }));
      }

      // Log role emergence event
      if (roleMetadata) {
        setRoleEvents(prev => [...prev, { ...roleMetadata, userInput: userMessage.content }]);
      }

      // Detect phase change
      const newPhase = detectPhase(rawContent);
      if (newPhase) setCurrentPhase(newPhase);

      const assistantMessage: Message = {
        role: 'assistant',
        content: cleanResponse,
        timestamp: new Date(),
        phase: newPhase || currentPhase,
        roleEmergence: roleMetadata || undefined
      };

      setMessages(prev => [...prev, assistantMessage]);
    } catch (error) {
      console.error('Error:', error);
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: `Error: ${error instanceof Error ? error.message : 'Failed to connect'}. Check your API key and try again.`,
        timestamp: new Date()
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  // Reset conversation
  const resetConversation = () => {
    setMessages([]);
    setCurrentPhase('explore');
    setRoleEvents([]);
  };

  const phaseInfo = PHASE_DESCRIPTIONS[currentPhase];

  // Calculate role stats
  const roleStats = roleEvents.length > 0 ? (() => {
    const stats: Record<string, { chosen: number; suppressed: number }> = {};
    for (const event of roleEvents) {
      if (event.roleCommitted) {
        if (!stats[event.roleCommitted]) stats[event.roleCommitted] = { chosen: 0, suppressed: 0 };
        stats[event.roleCommitted].chosen++;
      }
      for (const s of event.rolesSuppressed || []) {
        if (!stats[s.role]) stats[s.role] = { chosen: 0, suppressed: 0 };
        stats[s.role].suppressed++;
      }
    }
    return stats;
  })() : null;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="border-b border-gray-800 p-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="text-2xl">🔺</div>
            <div>
              <h1 className="text-xl font-bold">TriLoop Playground</h1>
              <p className="text-sm text-gray-400">Intent Stabilization Protocol v2</p>
            </div>
          </div>
          
          <div className="flex items-center gap-3">
            {/* Phase Indicator */}
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full bg-gray-800`}>
              <span className="text-lg">{phaseInfo.icon}</span>
              <span className={`text-sm font-medium phase-${currentPhase}`}>
                {phaseInfo.name}
              </span>
            </div>

            {/* Role Debug Toggle */}
            <button
              onClick={() => setShowRoleDebug(!showRoleDebug)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition ${
                showRoleDebug 
                  ? 'bg-purple-900/50 text-purple-400 border border-purple-700' 
                  : 'bg-gray-800 text-gray-400 hover:text-white'
              }`}
              title="Show Role Emergence"
            >
              <Eye size={16} />
              <span className="text-sm">Roles</span>
            </button>

            {/* Antagonist Toggle */}
            <button
              onClick={() => setAntagonistMode(!antagonistMode)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition ${
                antagonistMode 
                  ? 'bg-red-900/50 text-red-400 border border-red-700' 
                  : 'bg-gray-800 text-gray-400 hover:text-white'
              }`}
              title="Reflective Antagonist Mode"
            >
              <Zap size={16} />
              <span className="text-sm">Friction</span>
            </button>

            {/* Learning Log Button */}
            <button
              onClick={() => setShowLearning(!showLearning)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition ${
                learningLog.wounds.length > 0 || learningLog.scars.length > 0
                  ? 'bg-yellow-900/30 text-yellow-500' 
                  : 'bg-gray-800 text-gray-400'
              }`}
              title="Wounds/Scars/Memories"
            >
              <Brain size={16} />
              <span className="text-sm">{learningLog.wounds.length + learningLog.scars.length + learningLog.memories.length}</span>
            </button>

            {/* Settings */}
            <button
              onClick={() => setShowSettings(!showSettings)}
              className="p-2 rounded-lg bg-gray-800 hover:bg-gray-700 transition"
            >
              <Settings size={20} />
            </button>
          </div>
        </div>
      </header>

      {/* Settings Panel */}
      {showSettings && (
        <div className="border-b border-gray-800 bg-gray-900/50 p-4 animate-slide-up">
          <div className="max-w-5xl mx-auto space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <Key size={18} /> Configuration
              </h2>
              <button onClick={() => setShowSettings(false)} className="text-gray-400 hover:text-white">
                <X size={20} />
              </button>
            </div>
            
            <div className="grid md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm text-gray-400 mb-1">OpenRouter API Key</label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="sk-or-v1-..."
                  className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg focus:outline-none focus:border-indigo-500"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Get your key at <a href="https://openrouter.ai/keys" target="_blank" className="text-indigo-400 hover:underline">openrouter.ai/keys</a>
                </p>
              </div>
              
              <div>
                <label className="block text-sm text-gray-400 mb-1">Model</label>
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg focus:outline-none focus:border-indigo-500"
                >
                  <option value="anthropic/claude-sonnet-4-5">Claude Sonnet 4.5</option>
                  <option value="anthropic/claude-haiku-3-5">Claude Haiku 3.5</option>
                  <option value="openai/gpt-4o">GPT-4o</option>
                  <option value="openai/gpt-4o-mini">GPT-4o Mini</option>
                  <option value="google/gemini-2.0-flash-exp">Gemini 2.0 Flash</option>
                </select>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Learning Panel */}
      {showLearning && (
        <div className="border-b border-gray-800 bg-yellow-900/10 p-4 animate-slide-up max-h-64 overflow-y-auto">
          <div className="max-w-5xl mx-auto">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-semibold text-yellow-500">🧠 Learning Log (Wounds → Scars → Memories)</h2>
              <button onClick={() => setShowLearning(false)} className="text-gray-400 hover:text-white">
                <X size={20} />
              </button>
            </div>
            
            {learningLog.wounds.length === 0 && learningLog.scars.length === 0 && learningLog.memories.length === 0 ? (
              <p className="text-gray-500 text-sm">No learning events yet. Failures will be logged here as wounds, then consolidated into scars and memories.</p>
            ) : (
              <div className="space-y-3">
                {learningLog.wounds.map(w => (
                  <div key={w.id} className="bg-red-900/20 rounded-lg p-2 text-sm border border-red-900/30">
                    <span className="text-red-400 font-medium">WOUND:</span> {w.trigger}
                    <div className="text-gray-400 text-xs mt-1">Roles: {w.rolesEmergent.join(', ')} | {w.coherenceFailure}</div>
                  </div>
                ))}
                {learningLog.scars.map(s => (
                  <div key={s.id} className="bg-orange-900/20 rounded-lg p-2 text-sm border border-orange-900/30">
                    <span className="text-orange-400 font-medium">SCAR:</span> {s.pattern} (×{s.failureCount})
                    <div className="text-gray-400 text-xs mt-1">{s.signal}</div>
                  </div>
                ))}
                {learningLog.memories.map(m => (
                  <div key={m.id} className="bg-green-900/20 rounded-lg p-2 text-sm border border-green-900/30">
                    <span className="text-green-400 font-medium">MEMORY:</span> {m.rolePattern}
                    <div className="text-gray-400 text-xs mt-1">Trust: {m.trust > 0 ? '+' : ''}{m.trust}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Role Stats Panel */}
      {showRoleDebug && roleStats && Object.keys(roleStats).length > 0 && (
        <div className="border-b border-gray-800 bg-purple-900/10 p-3">
          <div className="max-w-5xl mx-auto">
            <div className="flex items-center gap-4 text-sm overflow-x-auto">
              <span className="text-purple-400 font-medium shrink-0">Role Stats:</span>
              {Object.entries(roleStats).map(([role, stats]) => (
                <div key={role} className="flex items-center gap-2 bg-gray-800/50 rounded-full px-3 py-1 shrink-0">
                  <span className="text-gray-300">{role}</span>
                  <span className="text-green-400">✓{stats.chosen}</span>
                  <span className="text-red-400">✗{stats.suppressed}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Main Chat Area */}
      <main className="flex-1 overflow-hidden">
        <div className="max-w-5xl mx-auto h-full flex flex-col p-4">
          {/* Messages */}
          <div className="flex-1 overflow-y-auto space-y-4 pb-4">
            {messages.length === 0 ? (
              <div className="h-full flex items-center justify-center">
                <div className="text-center max-w-lg">
                  <div className="text-6xl mb-4">🔺</div>
                  <h2 className="text-2xl font-bold mb-2">Welcome to TriLoop v2</h2>
                  <p className="text-gray-400 mb-6">
                    An intent stabilization protocol with <span className="text-purple-400">role emergence tracking</span>. 
                    Watch how the AI considers multiple stances before committing.
                  </p>
                  <div className="grid grid-cols-3 gap-4 text-sm mb-6">
                    <div className="bg-gray-800/50 rounded-lg p-3">
                      <div className="text-green-400 font-medium">🌱 Explore</div>
                      <div className="text-gray-500">Play-first discovery</div>
                    </div>
                    <div className="bg-gray-800/50 rounded-lg p-3">
                      <div className="text-yellow-400 font-medium">🔄 Reflect</div>
                      <div className="text-gray-500">Sit with ambiguity</div>
                    </div>
                    <div className="bg-gray-800/50 rounded-lg p-3">
                      <div className="text-blue-400 font-medium">⚡ Realize</div>
                      <div className="text-gray-500">Consolidate action</div>
                    </div>
                  </div>
                  <div className="text-left bg-gray-800/30 rounded-lg p-4 text-sm">
                    <div className="text-purple-400 font-medium mb-2">🆕 What's New in v2:</div>
                    <ul className="text-gray-400 space-y-1">
                      <li>• <span className="text-purple-300">Role emergence</span> - See which stances the AI considered</li>
                      <li>• <span className="text-yellow-300">Wounds → Scars → Memories</span> - Learning from failures</li>
                      <li>• <span className="text-red-300">Friction mode</span> - Make decision-space visible</li>
                    </ul>
                  </div>
                  {!apiKey && (
                    <p className="text-yellow-500 mt-6 text-sm">
                      ⚠️ Add your OpenRouter API key in settings to start
                    </p>
                  )}
                </div>
              </div>
            ) : (
              messages.map((msg, i) => (
                <div
                  key={i}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'} animate-slide-up`}
                >
                  <div className={`max-w-[85%] ${msg.role === 'user' ? '' : 'space-y-2'}`}>
                    {/* Role emergence metadata (shown above assistant messages) */}
                    {showRoleDebug && msg.role === 'assistant' && msg.roleEmergence && (
                      <div className="text-xs bg-purple-900/30 text-purple-300 rounded-lg px-3 py-1.5 mb-1 border border-purple-800/50">
                        <span className="opacity-70">Roles:</span> {msg.roleEmergence.rolesConsidered?.join(' + ')} → 
                        <span className="text-green-400 ml-1">{msg.roleEmergence.roleCommitted}</span>
                        {msg.roleEmergence.rolesSuppressed && msg.roleEmergence.rolesSuppressed.length > 0 && (
                          <span className="text-red-400 ml-2">
                            (suppressed: {msg.roleEmergence.rolesSuppressed.map(s => s.role).join(', ')})
                          </span>
                        )}
                      </div>
                    )}
                    
                    <div
                      className={`rounded-2xl px-4 py-3 ${
                        msg.role === 'user'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-gray-800 text-gray-100'
                      }`}
                    >
                      <div className="whitespace-pre-wrap">{msg.content}</div>
                      {msg.phase && msg.role === 'assistant' && (
                        <div className={`text-xs mt-2 opacity-60 phase-${msg.phase}`}>
                          {PHASE_DESCRIPTIONS[msg.phase].icon} {msg.phase.toUpperCase()}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
            {isLoading && (
              <div className="flex justify-start">
                <div className="bg-gray-800 rounded-2xl px-4 py-3">
                  <div className="flex items-center gap-2 text-gray-400">
                    <div className="animate-pulse-soft">Lyra is considering roles...</div>
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Area */}
          <div className="border-t border-gray-800 pt-4">
            <div className="flex gap-2">
              <button
                onClick={resetConversation}
                className="p-3 rounded-xl bg-gray-800 hover:bg-gray-700 transition text-gray-400 hover:text-white"
                title="Reset conversation"
              >
                <RotateCcw size={20} />
              </button>
              <div className="flex-1 relative">
                <textarea
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      sendMessage();
                    }
                  }}
                  placeholder={apiKey ? "What's on your mind?" : "Add your API key in settings first..."}
                  disabled={!apiKey}
                  rows={1}
                  className="w-full px-4 py-3 bg-gray-800 border border-gray-700 rounded-xl focus:outline-none focus:border-indigo-500 resize-none disabled:opacity-50"
                />
              </div>
              <button
                onClick={sendMessage}
                disabled={!input.trim() || !apiKey || isLoading}
                className="p-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Send size={20} />
              </button>
            </div>
            <div className="flex items-center justify-between mt-2 text-xs text-gray-500">
              <span>Press Enter to send, Shift+Enter for new line</span>
              <div className="flex gap-3">
                {showRoleDebug && <span className="text-purple-400">👁 Role tracking on</span>}
                {antagonistMode && <span className="text-red-400">⚡ Friction mode</span>}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
