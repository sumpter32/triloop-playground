// Role Emergence Tracking for TriLoop
// Tracks decision-space, not just behavior

export interface RoleEmergence {
  timestamp: number;
  messageId: string;
  rolesConsidered: string[];
  roleCommitted: string;
  rolesSuppressed: Array<{
    role: string;
    suppressionReason: string;
  }>;
  userInput: string;
  modelResponse: string;
}

export interface RoleLog {
  sessionId: string;
  emergenceEvents: RoleEmergence[];
}

// Wounds, Scars, Memories - learning from role pattern failures

export interface Wound {
  id: string;
  timestamp: number;
  trigger: string;
  rolesEmergent: string[];
  coherenceFailure: string;
  phase: 'explore' | 'reflect' | 'realize';
  userFeedback?: string;
}

export interface Scar {
  id: string;
  pattern: string;
  wounds: string[];
  failureCount: number;
  signal: string;
  firstSeen: number;
  lastSeen: number;
}

export interface Memory {
  id: string;
  rolePattern: string;
  trust: number; // -5 (avoid) to +5 (reliable)
  contexts: Array<{
    condition: string;
    reliability: 'reliable' | 'unreliable';
  }>;
  derivedFrom: string[];
  confidence: number;
}

export interface TinyScARLog {
  wounds: Wound[];
  scars: Scar[];
  memories: Memory[];
}

/**
 * Parse the [ROLES: ...] metadata from model response
 * Returns the metadata and the clean response without the role tag
 */
export function parseRoleEmergence(response: string): {
  metadata: Partial<RoleEmergence> | null;
  cleanResponse: string;
} {
  const rolePattern = /\[ROLES:\s*([^\|]+)\s*\|\s*committing to:\s*([^\|]+)\s*\|\s*suppressing\s+([^\]]+)\]/i;
  const match = response.match(rolePattern);
  
  if (!match) {
    return { metadata: null, cleanResponse: response };
  }
  
  const [fullMatch, considered, committed, suppressed] = match;
  const rolesConsidered = considered.split('+').map(r => r.trim().toLowerCase());
  const roleCommitted = committed.trim().toLowerCase();
  
  // Parse suppression reasons (format: "role because: reason" or "role: reason")
  const suppressedParts = suppressed.split(/\s*because:\s*|\s*:\s*/);
  const suppressedRole = suppressedParts[0]?.trim().toLowerCase() || '';
  const reason = suppressedParts.slice(1).join(':').trim() || 'not dominant';
  
  return {
    metadata: {
      timestamp: Date.now(),
      messageId: crypto.randomUUID(),
      rolesConsidered,
      roleCommitted,
      rolesSuppressed: rolesConsidered
        .filter(r => r !== roleCommitted)
        .map(r => ({
          role: r,
          suppressionReason: r === suppressedRole ? reason : 'not dominant'
        })),
      modelResponse: response.replace(fullMatch, '').trim()
    },
    cleanResponse: response.replace(fullMatch, '').trim()
  };
}

/**
 * Parse WOUND markers from model response
 */
export function parseWound(response: string, phase: 'explore' | 'reflect' | 'realize'): Wound | null {
  const woundPattern = /📋\s*WOUND:\s*"?([^"|]+)"?\s*\|\s*roles_emergent=\[([^\]]+)\]\s*\|\s*coherence_fail=([^|]+)\s*\|\s*context=(\w+)/i;
  const match = response.match(woundPattern);
  
  if (!match) return null;
  
  return {
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    trigger: match[1].trim(),
    rolesEmergent: match[2].split(',').map(r => r.trim().toLowerCase()),
    coherenceFailure: match[3].trim(),
    phase: (match[4].toLowerCase() as 'explore' | 'reflect' | 'realize') || phase
  };
}

/**
 * Parse SCAR markers from model response
 */
export function parseScar(response: string): Partial<Scar> | null {
  const scarPattern = /📋\s*SCAR:\s*([^|]+)\s*\|\s*failure_count=(\d+)\s*\|\s*signal=(.+?)(?:\n|$)/i;
  const match = response.match(scarPattern);
  
  if (!match) return null;
  
  return {
    id: crypto.randomUUID(),
    pattern: match[1].trim(),
    failureCount: parseInt(match[2], 10),
    signal: match[3].trim(),
    lastSeen: Date.now()
  };
}

/**
 * Parse MEMORY markers from model response  
 */
export function parseMemory(response: string): Partial<Memory> | null {
  const memoryPattern = /📋\s*MEMORY:\s*([^|]+)\s*\|\s*trust=([-+]?\d+)\s*\|\s*contexts=(.+?)(?:\n|$)/i;
  const match = response.match(memoryPattern);
  
  if (!match) return null;
  
  return {
    id: crypto.randomUUID(),
    rolePattern: match[1].trim(),
    trust: parseInt(match[2], 10),
    contexts: [], // Would need more parsing for structured contexts
    confidence: Math.abs(parseInt(match[2], 10)) / 5 // Normalize trust to 0-1
  };
}

/**
 * Extract all learning markers from a response
 */
export function extractLearningMarkers(response: string, phase: 'explore' | 'reflect' | 'realize') {
  return {
    wound: parseWound(response, phase),
    scar: parseScar(response),
    memory: parseMemory(response)
  };
}

/**
 * Get role statistics from a log
 */
export function getRoleStats(log: RoleLog) {
  const stats: Record<string, { chosen: number; suppressed: number }> = {};
  
  for (const event of log.emergenceEvents) {
    // Count committed roles
    if (!stats[event.roleCommitted]) {
      stats[event.roleCommitted] = { chosen: 0, suppressed: 0 };
    }
    stats[event.roleCommitted].chosen++;
    
    // Count suppressed roles
    for (const suppressed of event.rolesSuppressed) {
      if (!stats[suppressed.role]) {
        stats[suppressed.role] = { chosen: 0, suppressed: 0 };
      }
      stats[suppressed.role].suppressed++;
    }
  }
  
  return stats;
}
