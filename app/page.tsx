'use client';

import { useState, useRef, useEffect } from 'react';
import { Send, Settings, Zap, MessageCircle, AlertTriangle, X, Key, RotateCcw } from 'lucide-react';
import { buildSystemPrompt, PHASE_DESCRIPTIONS } from '@/lib/triloop-prompts';

type Phase = 'explore' | 'reflect' | 'realize';
type Message = {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: Date;
  phase?: Phase;
};

type Scar = {
  id: string;
  name: string;
  trigger: string;
  failure: string;
  repair: string;
  prevention: string;
  timestamp: Date;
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
  const [showScars, setShowScars] = useState(false);
  const [scars, setScars] = useState<Scar[]>([]);
  const [model, setModel] = useState('anthropic/claude-sonnet-4-5');
  
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Load API key from localStorage
  useEffect(() => {
    const savedKey = localStorage.getItem('triloop-api-key');
    const savedModel = localStorage.getItem('triloop-model');
    if (savedKey) setApiKey(savedKey);
    if (savedModel) setModel(savedModel);
  }, []);

  // Save API key
  useEffect(() => {
    if (apiKey) localStorage.setItem('triloop-api-key', apiKey);
  }, [apiKey]);

  useEffect(() => {
    if (model) localStorage.setItem('triloop-model', model);
  }, [model]);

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

  // Extract SCAR from response
  const extractScar = (content: string): Scar | null => {
    const scarMatch = content.match(/📋 SCAR: (.+?) \| trigger=(.+?) \| fail=(.+?) \| repair=(.+?) \| prevent=(.+)/);
    if (scarMatch) {
      return {
        id: Date.now().toString(),
        name: scarMatch[1],
        trigger: scarMatch[2],
        failure: scarMatch[3],
        repair: scarMatch[4],
        prevention: scarMatch[5],
        timestamp: new Date()
      };
    }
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
        includeTinyScar: true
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
      const assistantContent = data.choices[0]?.message?.content || 'No response';

      // Detect phase change
      const newPhase = detectPhase(assistantContent);
      if (newPhase) setCurrentPhase(newPhase);

      // Extract SCAR if present
      const scar = extractScar(assistantContent);
      if (scar) setScars(prev => [...prev, scar]);

      const assistantMessage: Message = {
        role: 'assistant',
        content: assistantContent,
        timestamp: new Date(),
        phase: newPhase || currentPhase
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
  };

  const phaseInfo = PHASE_DESCRIPTIONS[currentPhase];

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="border-b border-gray-800 p-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="text-2xl">🔺</div>
            <div>
              <h1 className="text-xl font-bold">TriLoop Playground</h1>
              <p className="text-sm text-gray-400">Intent Stabilization Protocol Demo</p>
            </div>
          </div>
          
          <div className="flex items-center gap-4">
            {/* Phase Indicator */}
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full bg-gray-800`}>
              <span className="text-lg">{phaseInfo.icon}</span>
              <span className={`text-sm font-medium phase-${currentPhase}`}>
                {phaseInfo.name}
              </span>
            </div>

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

            {/* Scars Button */}
            <button
              onClick={() => setShowScars(!showScars)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition ${
                scars.length > 0 ? 'bg-yellow-900/30 text-yellow-500' : 'bg-gray-800 text-gray-400'
              }`}
            >
              <AlertTriangle size={16} />
              <span className="text-sm">{scars.length}</span>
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
          <div className="max-w-4xl mx-auto space-y-4">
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

      {/* Scars Panel */}
      {showScars && scars.length > 0 && (
        <div className="border-b border-gray-800 bg-yellow-900/10 p-4 animate-slide-up">
          <div className="max-w-4xl mx-auto">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-semibold text-yellow-500">📋 TinySCAR Log</h2>
              <button onClick={() => setShowScars(false)} className="text-gray-400 hover:text-white">
                <X size={20} />
              </button>
            </div>
            <div className="space-y-2">
              {scars.map(scar => (
                <div key={scar.id} className="bg-gray-800/50 rounded-lg p-3 text-sm">
                  <div className="font-medium text-yellow-400">{scar.name}</div>
                  <div className="text-gray-400 mt-1">
                    <span className="text-gray-500">Trigger:</span> {scar.trigger}
                  </div>
                  <div className="text-gray-400">
                    <span className="text-gray-500">Prevention:</span> {scar.prevention}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Main Chat Area */}
      <main className="flex-1 overflow-hidden">
        <div className="max-w-4xl mx-auto h-full flex flex-col p-4">
          {/* Messages */}
          <div className="flex-1 overflow-y-auto space-y-4 pb-4">
            {messages.length === 0 ? (
              <div className="h-full flex items-center justify-center">
                <div className="text-center max-w-md">
                  <div className="text-6xl mb-4">🔺</div>
                  <h2 className="text-2xl font-bold mb-2">Welcome to TriLoop</h2>
                  <p className="text-gray-400 mb-6">
                    An intent stabilization protocol for human-AI collaboration. 
                    Start a conversation to explore the framework.
                  </p>
                  <div className="grid grid-cols-3 gap-4 text-sm">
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
                  <div
                    className={`max-w-[80%] rounded-2xl px-4 py-3 ${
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
              ))
            )}
            {isLoading && (
              <div className="flex justify-start">
                <div className="bg-gray-800 rounded-2xl px-4 py-3">
                  <div className="flex items-center gap-2 text-gray-400">
                    <div className="animate-pulse-soft">Lyra is thinking...</div>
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
              {antagonistMode && (
                <span className="text-red-400">⚡ Friction mode active</span>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
