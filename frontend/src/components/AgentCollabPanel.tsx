import React from 'react'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export interface LogEntry {
  agent: string
  agentCn?: string
  model?: string
  thinking: string
  summary?: string
  done: boolean
}

export interface AgentCollabPanelProps {
  log: LogEntry[]
  layout?: any
  flowScore?: number
  fairnessGrade?: string
  fairnessReport?: string
  executiveSummary?: string
  actionChecklist?: any
  estimatedImprovement?: string
  metrics?: Record<string, any>
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const AGENTS = [
  { key: 'Visual Interpreter', cn: '视觉解析员', icon: '👁️', color: 'indigo',  bgIdle: 'bg-indigo-50',  borderIdle: 'border-indigo-200' },
  { key: 'Layout Planner',    cn: '布局规划师',  icon: '📐',  color: 'blue',   bgIdle: 'bg-blue-50',   borderIdle: 'border-blue-200' },
  { key: 'Risk & Flow Expert',cn: '风险与流控专家',icon: '🚦', color: 'amber',  bgIdle: 'bg-amber-50',  borderIdle: 'border-amber-200' },
  { key: 'Fairness Arbiter',  cn: '公平性与补偿仲裁',icon:'⚖️',color: 'emerald',bgIdle: 'bg-emerald-50',borderIdle: 'border-emerald-200'},
  { key: 'Chief Operations Assistant', cn: '首席运营助手', icon: '🎯', color: 'violet', bgIdle: 'bg-violet-50', borderIdle: 'border-violet-200' },
]

type Status = 'idle' | 'thinking' | 'done'

const STATUS_META: Record<Status, { label: string; badge: string; dot: string }> = {
  idle:     { label: '空闲',   badge: 'bg-gray-100 text-gray-500', dot: 'bg-gray-300' },
  thinking: { label: '思考中', badge: 'bg-blue-100 text-blue-700', dot: 'bg-blue-500 animate-pulse' },
  done:     { label: '已完成', badge: 'bg-green-100 text-green-700', dot: 'bg-green-500' },
}

// Static color maps (avoid dynamic Tailwind class names in JSX)
const COLOR_MAP: Record<string, {
  bg500: string; bg600: string; bg400: string; ring: string; shadow: string; textWhite: string;
}> = {
  indigo:  { bg500: 'bg-indigo-500',  bg600: 'bg-indigo-600',  bg400: 'bg-indigo-400',  ring: 'ring-indigo-300',  shadow: 'shadow-indigo-200',  textWhite: 'text-white' },
  blue:    { bg500: 'bg-blue-500',    bg600: 'bg-blue-600',    bg400: 'bg-blue-400',    ring: 'ring-blue-300',    shadow: 'shadow-blue-200',    textWhite: 'text-white' },
  amber:   { bg500: 'bg-amber-500',   bg600: 'bg-amber-600',   bg400: 'bg-amber-400',   ring: 'ring-amber-300',   shadow: 'shadow-amber-200',   textWhite: 'text-white' },
  emerald: { bg500: 'bg-emerald-500', bg600: 'bg-emerald-600', bg400: 'bg-emerald-400', ring: 'ring-emerald-300', shadow: 'shadow-emerald-200', textWhite: 'text-white' },
  violet:  { bg500: 'bg-violet-500',  bg600: 'bg-violet-600',  bg400: 'bg-violet-400',  ring: 'ring-violet-300',  shadow: 'shadow-violet-200',  textWhite: 'text-white' },
}

// ---------------------------------------------------------------------------
// Flow-particles animation (keyframes injected once via <style>)
// ---------------------------------------------------------------------------
const STYLE_ID = 'agent-collab-flow-style'

const injectStyle = () => {
  if (typeof document === 'undefined') return
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
    @keyframes flowDown {
      from { transform: translateY(-6px); opacity: 0; }
      30%    { opacity: 1; }
      70%    { opacity: 1; }
      to     { transform: translateY(14px); opacity: 0; }
    }
    @keyframes fadeIn {
      from { opacity: 0; transform: translateY(4px); }
      to   { opacity: 1; transform: translateY(0); }
    }
    @keyframes scaleIn {
      from { opacity: 0; transform: scale(0.92); }
      to   { opacity: 1; transform: scale(1); }
    }
    @keyframes pulseRing {
      0%   { transform: scale(1);   opacity: 0.6; }
      70%  { transform: scale(1.6); opacity: 0; }
      100% { transform: scale(1);   opacity: 0; }
    }
    .flow-particle-active {
      animation: flowDown 0.9s ease-in-out infinite;
    }
    .flow-particle-active-delay {
      animation: flowDown 0.9s ease-in-out 0.45s infinite;
    }
    .anim-fade-in {
      animation: fadeIn 0.35s ease-out;
    }
    .anim-scale-in {
      animation: scaleIn 0.3s ease-out;
    }
    .pulse-ring {
      animation: pulseRing 1.4s ease-out infinite;
    }
  `
  document.head.appendChild(style)
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

interface AgentNodeProps {
  a: typeof AGENTS[0]
  entry: LogEntry | undefined
  index: number
  total: number
}

const AgentNode: React.FC<AgentNodeProps> = ({ a, entry, index, total }) => {
  const isThinking = !!entry && !entry.done
  const isDone = !!entry && entry.done
  const isIdle = !entry
  const status: Status = isIdle ? 'idle' : isThinking ? 'thinking' : 'done'
  const meta = STATUS_META[status]
  const c = COLOR_MAP[a.color] || COLOR_MAP.indigo

  return (
    <div className="flex gap-3">
      <div className="flex flex-col items-center">
        <div className="relative">
          {isThinking && (
            <div className={`absolute inset-0 rounded-full border-2 ${c.ring} pulse-ring`} />
          )}
          <div
            className={`
              w-9 h-9 rounded-full flex items-center justify-center text-base shrink-0
              transition-all duration-500
              ${isDone
                ? `${c.bg600} ${c.textWhite} shadow-lg ${c.shadow}`
                : isThinking
                  ? `${c.bg500} ${c.textWhite} shadow-lg ${c.shadow} ring-4 ${c.ring}`
                  : 'bg-gray-200 text-gray-500'
              }
            `}
          >
            {isDone ? '✓' : a.icon}
          </div>
        </div>

        {index < total - 1 && (
          <div className="relative w-px flex-1 my-1">
            <div className="absolute inset-0 bg-gray-200 rounded-full" />
            {isDone && (
              <div className={`absolute top-0 left-0 w-full ${c.bg400} rounded-full`} />
            )}
            {isThinking && (
              <>
                <div className="absolute left-0 flow-particle-active">
                  <div className={`w-1 h-1.5 rounded-full ${c.bg400}`} />
                </div>
                <div className={`absolute left-0 flow-particle-active-delay ${c.bg400}`} style={{ top: '6px' }}>
                  <div className={`w-1 h-1.5 rounded-full ${c.bg400}`} />
                </div>
              </>
            )}
          </div>
        )}
      </div>

      <div className={`flex-1 pb-5`}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-gray-900 text-sm">
              {index + 1}. {a.cn}
            </span>
            {entry?.model && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 truncate max-w-[140px]">
                {entry.model}
              </span>
            )}
          </div>
          <span
            className={`
              flex items-center gap-1 text-xs px-2 py-0.5 rounded-full
              transition-colors duration-300
              ${meta.badge}
            `}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
            {meta.label}
          </span>
        </div>

        <p className="text-xs text-gray-400 mt-0.5">{a.key}</p>

        {isDone && entry?.summary && (
          <div
            className={`
              mt-2 rounded-lg px-3 py-2 text-sm anim-fade-in
              ${a.bgIdle} border ${a.borderIdle} text-gray-800
            `}
          >
            <span className="font-medium">工作输出：</span>
            {entry.summary}
          </div>
        )}

        {isThinking && (
          <div className="mt-2 text-xs text-gray-400">
            思考中…
          </div>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Final Report
// ---------------------------------------------------------------------------

interface FinalReportProps {
  log: LogEntry[]
  layout: any
  flowScore: number | undefined
  fairnessGrade: string | undefined
  fairnessReport: string | undefined
}

const FinalReport: React.FC<FinalReportProps> = ({
  log, layout, flowScore, fairnessGrade, fairnessReport
}) => {
  if (!layout) return null

  const doneEntries = log.filter((e) => e.done && e.summary)
  const warnings: string[] = layout.warnings ?? []
  const suggestions: string[] = layout.optimization_suggestions ?? []
  const assignments = layout.assignments ?? []
  const disadvantaged = assignments.filter(
    (a: any) => a.needs_compensation || a.h5_priority
  )

  return (
    <div className="anim-scale-in">
      <div className="flex items-center gap-3 my-5">
        <div className="flex-1 h-px bg-indigo-100" />
        <span className="text-xs font-semibold text-indigo-400 tracking-wider">
          OPTIMIZATION REPORT
        </span>
        <div className="flex-1 h-px bg-indigo-100" />
      </div>

      {doneEntries.length > 0 && (
        <div className="space-y-2 mb-5">
          {doneEntries.map((e, i) => (
            <div key={i} className="flex gap-2 text-sm anim-fade-in" style={{ animationDelay: `${i * 80}ms` }}>
              <span className="text-indigo-500 shrink-0">▸</span>
              <span className="font-medium text-indigo-700 shrink-0 w-20">
                {e.agentCn?.split(' ')[0] ?? e.agent}：
              </span>
              <span className="text-gray-700">{e.summary}</span>
            </div>
          ))}
        </div>
      )}

      {/* Chief — 一句话行动摘要 */}
      {layout?.executive_summary && (
        <div className="bg-violet-50 border border-violet-200 rounded-xl p-4 mb-4 anim-fade-in">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-lg">🎯</span>
            <p className="text-sm font-semibold text-violet-800">首席运营助手 · 一句话行动摘要</p>
          </div>
          <p className="text-sm text-violet-700 leading-relaxed">{layout.executive_summary}</p>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        <div className="bg-indigo-50 rounded-xl py-3 text-center border border-indigo-100">
          <p className="text-2xl font-bold text-indigo-600">{assignments.length}</p>
          <p className="text-xs text-gray-500 mt-0.5">已分配摊位数</p>
        </div>
        <div className="bg-emerald-50 rounded-xl py-3 text-center border border-emerald-100">
          <p className="text-2xl font-bold text-emerald-600">{layout.total_area_used ?? (assignments.length * 4)}</p>
          <p className="text-xs text-gray-500 mt-0.5">占用面积 (单位)</p>
        </div>
        <div className="bg-amber-50 rounded-xl py-3 text-center border border-amber-100">
          <p className="text-2xl font-bold text-amber-600">{flowScore ?? '—'}</p>
          <p className="text-xs text-gray-500 mt-0.5">人流评分 (0-100)</p>
        </div>
        <div className="bg-purple-50 rounded-xl py-3 text-center border border-purple-100">
          <p className="text-2xl font-bold text-purple-600">{fairnessGrade ?? '—'}</p>
          <p className="text-xs text-gray-500 mt-0.5">公平评级</p>
        </div>
      </div>

      {/* Chief's Action Checklist */}
      {layout?.action_checklist && (
        <div className="bg-white border border-gray-200 rounded-xl p-4 mb-4">
          <p className="text-sm font-semibold text-gray-900 mb-3">📋 综合行动清单</p>
          <div className="space-y-3">
            {(layout.action_checklist.critical ?? []).length > 0 && (
              <div>
                <p className="text-xs font-semibold text-red-600 mb-1">🔴 紧急事项</p>
                <ul className="space-y-1">
                  {layout.action_checklist.critical.map((item: any, i: number) => (
                    <li key={`c${i}`} className="text-sm text-red-700 flex gap-2">
                      <span className="shrink-0">›</span>
                      <span>{item.action}{item.reason ? ` — ${item.reason}` : ''}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {(layout.action_checklist.recommended ?? []).length > 0 && (
              <div>
                <p className="text-xs font-semibold text-yellow-600 mb-1">🟡 优化建议</p>
                <ul className="space-y-1">
                  {layout.action_checklist.recommended.map((item: any, i: number) => (
                    <li key={`r${i}`} className="text-sm text-yellow-700 flex gap-2">
                      <span className="shrink-0">›</span>
                      <span>{item.action}{item.reason ? ` — ${item.reason}` : ''}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {(layout.action_checklist.compensation ?? []).length > 0 && (
              <div>
                <p className="text-xs font-semibold text-green-600 mb-1">🟢 补偿措施</p>
                <ul className="space-y-1">
                  {layout.action_checklist.compensation.map((item: any, i: number) => (
                    <li key={`p${i}`} className="text-sm text-green-700 flex gap-2">
                      <span className="shrink-0">›</span>
                      <span>{item.action}{item.reason ? ` — ${item.reason}` : ''}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Estimated Improvement */}
      {layout?.estimated_improvement && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 mb-4">
          <p className="text-sm font-semibold text-emerald-800 mb-1">📈 预期改善效果</p>
          <p className="text-sm text-emerald-700 leading-relaxed">{layout.estimated_improvement}</p>
        </div>
      )}

      {/* Metrics Cards */}
      {layout?.metrics && Object.keys(layout.metrics).length > 0 && (
        <div className="grid grid-cols-3 gap-3 mb-5">
          {(Object.entries(layout.metrics) as [string, any][]).map(([key, val]) => (
            <div key={key} className="bg-gray-50 rounded-xl py-2 text-center border border-gray-100">
              <p className="text-lg font-bold text-gray-800">{String(val)}</p>
              <p className="text-[10px] text-gray-500 mt-0.5">
                {key === 'space_utilization' ? '空间利用率' :
                 key === 'gini_coefficient' ? '公平指数' :
                 key === 'avg_queue_time' ? '平均排队时长' : key}
              </p>
            </div>
          ))}
        </div>
      )}

      {disadvantaged.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-4">
          <p className="text-sm font-semibold text-amber-800 mb-1">
            ⚖️ 公平补偿方案
          </p>
          <p className="text-sm text-amber-700">
            共 <span className="font-bold">{disadvantaged.length}</span> 个劣势摊位已配置补偿：
            {disadvantaged.map((a: any) => a.team_name ?? a.booth_id).join('、')}
          </p>
        </div>
      )}

      {fairnessReport && (
        <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 mb-4">
          <p className="text-sm font-semibold text-indigo-800 mb-1">⚖️ 公平性结论</p>
          <p className="text-sm text-indigo-700 leading-relaxed">{fairnessReport}</p>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-4">
          <p className="text-sm font-semibold text-red-800 mb-2">⚠️ 风险预警</p>
          <ul className="space-y-1 text-sm text-red-700">
            {warnings.map((w: string, i: number) => (
              <li key={i} className="flex gap-2">
                <span className="text-red-400 shrink-0">›</span>
                <span>{w}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {suggestions.length > 0 && (
        <div className="bg-green-50 border border-green-200 rounded-xl p-4 mb-4">
          <p className="text-sm font-semibold text-green-800 mb-2">💡 优化建议</p>
          <ul className="space-y-1 text-sm text-green-700">
            {suggestions.map((s: string, i: number) => (
              <li key={i} className="flex gap-2">
                <span className="text-green-400 shrink-0">›</span>
                <span>{s}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main Panel
// ---------------------------------------------------------------------------

const AgentCollabPanel: React.FC<AgentCollabPanelProps> = ({
  log, layout, flowScore, fairnessGrade, fairnessReport
}) => {
  const hasActivity = log.length > 0
  const isDone = log.length === 5 && log.every((e) => e.done)
  const isRunning = hasActivity && !isDone

  React.useEffect(() => {
    injectStyle()
  }, [])

  return (
    <div
      className={`
        rounded-xl border transition-all duration-500
        ${hasActivity
          ? 'bg-white border-indigo-100 shadow-lg shadow-indigo-50/50'
          : 'bg-gray-50 border-gray-200'
        }
      `}
    >
      <div className="flex items-center justify-between px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="text-2xl">🧠</span>
          <div>
            <h3 className="font-bold text-gray-900 text-base">
              多智能体协作状态栏
            </h3>
            <p className="text-xs text-gray-400">
              5 个专家 Agent 依次解析 → 规划 → 推演 → 仲裁 → 综合决策
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {isRunning && (
            <span className="flex items-center gap-1.5 text-xs bg-indigo-50 text-indigo-600 px-2.5 py-1 rounded-full border border-indigo-100">
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse" />
              推演进行中
            </span>
          )}
          {isDone && (
            <span className="flex items-center gap-1.5 text-xs bg-green-50 text-green-600 px-2.5 py-1 rounded-full border border-green-100">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500" />
              推演完成
            </span>
          )}
          {!hasActivity && (
            <span className="text-xs bg-gray-100 text-gray-400 px-2.5 py-1 rounded-full">
              就绪
            </span>
          )}
        </div>
      </div>

      <div className="px-5 pt-2 pb-1">
        {AGENTS.map((a, i) => {
          const entry = log.find((e) => e.agent === a.key)
          return (
            <AgentNode
              key={a.key}
              a={a}
              entry={entry}
              index={i}
              total={AGENTS.length}
            />
          )
        })}
      </div>

      {isDone && (
        <div className="px-5 pb-5">
          <FinalReport
            log={log}
            layout={layout}
            flowScore={flowScore}
            fairnessGrade={fairnessGrade}
            fairnessReport={fairnessReport}
          />
        </div>
      )}
    </div>
  )
}

export default AgentCollabPanel
