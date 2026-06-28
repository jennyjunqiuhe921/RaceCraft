import React, { useRef, useState } from 'react'
import { Annotation, Team } from '../App'

interface LayoutGeneratorProps {
  annotations: Annotation[]
  teams: Team[]
  rules: string[]
  imageUrl: string | null
  onBack: () => void
}

interface AgentLogEntry {
  agent: string
  agentCn?: string
  model?: string
  thinking: string
  summary?: string
  done: boolean
}

const LayoutGenerator: React.FC<LayoutGeneratorProps> = ({
  annotations,
  teams,
  rules,
  imageUrl,
  onBack
}) => {
  const [isGenerating, setIsGenerating] = useState(false)
  const [layout, setLayout] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)
  const [log, setLog] = useState<AgentLogEntry[]>([])
  const [mode, setMode] = useState<'live' | 'mock' | null>(null)
  const [expoId, setExpoId] = useState<string | null>(null)
  const logEndRef = useRef<HTMLDivElement>(null)

  const scrollLog = () => {
    requestAnimationFrame(() =>
      logEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
    )
  }

  // 生成完成后自动存档到历史记录，并拿到记录 ID 作为虚拟游园新窗口链接
  const saveHistory = async (finalLayout: any) => {
    try {
      const res = await fetch('/api/history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          teams,
          rules,
          layout: finalLayout,
          image_base64: imageUrl
        })
      })
      const rec = await res.json()
      if (rec?.id) setExpoId(rec.id)
    } catch {
      /* 存档失败不影响主流程 */
    }
  }

  const handleEvent = (event: any) => {
    switch (event.type) {
      case 'mode':
        setMode(event.mode)
        break
      case 'agent_start':
        setLog((prev) => [
          ...prev,
          {
            agent: event.agent,
            agentCn: event.agent_cn,
            model: event.model,
            thinking: '',
            done: false
          }
        ])
        scrollLog()
        break
      case 'thinking':
        setLog((prev) => {
          const next = [...prev]
          for (let i = next.length - 1; i >= 0; i--) {
            if (next[i].agent === event.agent && !next[i].done) {
              next[i] = { ...next[i], thinking: next[i].thinking + event.text }
              break
            }
          }
          return next
        })
        scrollLog()
        break
      case 'agent_done':
        setLog((prev) => {
          const next = [...prev]
          for (let i = next.length - 1; i >= 0; i--) {
            if (next[i].agent === event.agent && !next[i].done) {
              next[i] = { ...next[i], done: true, summary: event.summary }
              break
            }
          }
          return next
        })
        scrollLog()
        break
      case 'warning':
        setError(event.message)
        break
      case 'final':
        setLayout(event.layout)
        saveHistory(event.layout)
        break
      case 'error':
        setError(event.message)
        break
    }
  }

  const measureImage = (src: string): Promise<{ w: number; h: number }> =>
    new Promise((resolve) => {
      const img = new Image()
      img.onload = () => resolve({ w: img.naturalWidth || 800, h: img.naturalHeight || 600 })
      img.onerror = () => resolve({ w: 800, h: 600 })
      img.src = src
    })

  const handleGenerate = async () => {
    setIsGenerating(true)
    setError(null)
    setLayout(null)
    setLog([])
    setMode(null)
    setExpoId(null)

    const { w, h } = imageUrl ? await measureImage(imageUrl) : { w: 800, h: 600 }

    const body = JSON.stringify({
      coordinates: annotations,
      teams,
      rules,
      image_width: w,
      image_height: h,
      image_base64: imageUrl
    })

    try {
      const response = await fetch('/api/generate-layout/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body
      })

      if (!response.ok || !response.body) {
        throw new Error('无法启动布局推演流')
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      // Parse the Server-Sent Events stream.
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })

        const parts = buffer.split('\n\n')
        buffer = parts.pop() ?? ''
        for (const part of parts) {
          const line = part.split('\n').find((l) => l.startsWith('data: '))
          if (!line) continue
          try {
            handleEvent(JSON.parse(line.slice(6)))
          } catch {
            /* ignore malformed event */
          }
        }
      }
    } catch (err) {
      setError(
        (err instanceof Error ? err.message : '发生未知错误') +
          '——已切换到本地演示数据'
      )
      // Offline demo fallback: synthesize a layout so the flow still completes.
      const mockLayout = {
        assignments: teams.map((team, i) => ({
          team_name: team.name,
          booth_id: `B${i + 1}`,
          category: team.category,
          x: 50 + (i % 5) * 140,
          y: 60 + Math.floor(i / 5) * 120,
          width: 90,
          height: 70,
          exposure_score: Math.max(0.1, 0.9 - i * 0.08),
          needs_compensation: i >= teams.length - 2,
          h5_priority: i >= teams.length - 2,
          h5_badge: i >= teams.length - 2 ? '推荐' : null
        })),
        warnings: ['入口区域可能拥挤，建议增加缓冲带'],
        optimization_suggestions: ['将入口排队区拓宽 2 米', '把抽奖摊位移近出口'],
        total_area_used: teams.length * 4,
        image_width: 800,
        image_height: 600
      }
      setMode('mock')
      setLayout(mockLayout)
      saveHistory(mockLayout)
    } finally {
      setIsGenerating(false)
    }
  }

  const viewW = layout?.image_width ?? 800
  const viewH = layout?.image_height ?? 600

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-semibold">AI 生成布局</h2>
        <button
          onClick={onBack}
          disabled={isGenerating}
          className="btn-secondary text-sm disabled:opacity-50"
        >
          ← 返回上一步
        </button>
      </div>
      <p className="text-gray-600 mb-6">
        四个专家 Agent 将依次解析场地、规划布局、推演人流并仲裁公平性。
      </p>

      {/* Generate Button */}
      <div className="text-center mb-6">
        <button
          onClick={handleGenerate}
          disabled={isGenerating}
          className="btn-primary text-lg px-8 py-4 disabled:opacity-50"
        >
          {isGenerating ? (
            <>
              <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white inline-block mr-2"></div>
              AI 推演中...
            </>
          ) : (
            '🤖 启动多智能体推演'
          )}
        </button>
      </div>

      {/* Live agent reasoning log */}
      {(isGenerating || log.length > 0) && (
        <div className="mb-6">
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-semibold">🧠 Agent 推演日志</h3>
            {mode && (
              <span
                className={`text-xs px-2 py-0.5 rounded-full ${
                  mode === 'live'
                    ? 'bg-green-100 text-green-700'
                    : 'bg-gray-100 text-gray-600'
                }`}
              >
                {mode === 'live' ? '实时模型推演' : '本地演示推演'}
              </span>
            )}
          </div>
          <div className="bg-gray-900 text-gray-100 rounded-lg p-4 max-h-72 overflow-y-auto font-mono text-xs space-y-3">
            {log.map((entry, i) => (
              <div key={i}>
                <div className="flex items-center gap-2">
                  {entry.done ? (
                    <span className="text-green-400">✓</span>
                  ) : (
                    <span className="animate-pulse text-blue-400">▶</span>
                  )}
                  <span className="text-blue-300 font-semibold">
                    {entry.agentCn || entry.agent}
                  </span>
                  {entry.model && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-700 text-gray-300">
                      {entry.model}
                    </span>
                  )}
                </div>
                {entry.thinking && (
                  <p className="text-gray-400 whitespace-pre-wrap mt-1 pl-5">
                    {entry.thinking}
                  </p>
                )}
                {entry.summary && (
                  <p className="text-emerald-300 mt-1 pl-5">→ {entry.summary}</p>
                )}
              </div>
            ))}
            <div ref={logEndRef} />
          </div>
        </div>
      )}

      {error && (
        <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 p-4 rounded-lg mb-6">
          ⚠️ {error}
        </div>
      )}

      {/* Results */}
      {layout && (
        <div className="space-y-6">
          {/* Summary Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-blue-50 p-4 rounded-lg text-center">
              <p className="text-2xl font-bold text-blue-600">{layout.assignments.length}</p>
              <p className="text-sm text-gray-600">已分配摊位</p>
            </div>
            <div className="bg-green-50 p-4 rounded-lg text-center">
              <p className="text-2xl font-bold text-green-600">{layout.total_area_used}m²</p>
              <p className="text-sm text-gray-600">占用总面积</p>
            </div>
            <div className="bg-yellow-50 p-4 rounded-lg text-center">
              <p className="text-2xl font-bold text-yellow-600">{layout.warnings.length}</p>
              <p className="text-sm text-gray-600">风险预警</p>
            </div>
            <div className="bg-purple-50 p-4 rounded-lg text-center">
              <p className="text-2xl font-bold text-purple-600">{layout.optimization_suggestions.length}</p>
              <p className="text-sm text-gray-600">优化建议</p>
            </div>
          </div>

          {/* Visual Layout */}
          {imageUrl && (
            <div className="bg-gray-50 rounded-lg p-4">
              <h3 className="font-semibold mb-3">生成布局可视化</h3>
              <div className="relative border-2 border-gray-300 rounded-lg overflow-hidden bg-white">
                <img src={imageUrl} alt="带布局的平面图" className="w-full h-auto" />
                <svg
                  className="absolute top-0 left-0 w-full h-full"
                  viewBox={`0 0 ${viewW} ${viewH}`}
                  preserveAspectRatio="xMidYMid meet"
                >
                  {layout.assignments.map((assignment: any, i: number) => (
                    <g key={i}>
                      <rect
                        x={assignment.x}
                        y={assignment.y}
                        width={assignment.width}
                        height={assignment.height}
                        fill={
                          assignment.needs_compensation
                            ? 'rgba(245, 158, 11, 0.6)'
                            : 'rgba(59, 130, 246, 0.6)'
                        }
                        stroke={assignment.needs_compensation ? '#d97706' : '#2563eb'}
                        strokeWidth="2"
                        rx="4"
                      />
                      <text
                        x={assignment.x + assignment.width / 2}
                        y={assignment.y + assignment.height / 2}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill="white"
                        fontSize="12"
                        fontWeight="bold"
                      >
                        {assignment.booth_id}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>
            </div>
          )}

          {/* 最终分析报告（汇总四个智能体的结论） */}
          <div className="bg-white border-2 border-primary-100 rounded-lg p-5">
            <h3 className="text-lg font-bold mb-4">📋 最终分析报告</h3>

            {log.filter((e) => e.done && e.summary).length > 0 && (
              <div className="space-y-2 mb-4">
                {log
                  .filter((e) => e.done && e.summary)
                  .map((e, i) => (
                    <div key={i} className="flex gap-2 text-sm">
                      <span className="font-semibold text-primary-700 shrink-0">
                        {i + 1}. {e.agentCn || e.agent}：
                      </span>
                      <span className="text-gray-700">{e.summary}</span>
                    </div>
                  ))}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4 text-center">
              <div className="bg-gray-50 rounded-lg py-2">
                <p className="text-xs text-gray-500">摊位数</p>
                <p className="font-bold text-gray-900">{layout.assignments.length}</p>
              </div>
              <div className="bg-gray-50 rounded-lg py-2">
                <p className="text-xs text-gray-500">占用面积</p>
                <p className="font-bold text-gray-900">{layout.total_area_used}m²</p>
              </div>
              <div className="bg-gray-50 rounded-lg py-2">
                <p className="text-xs text-gray-500">人流评分</p>
                <p className="font-bold text-gray-900">{layout.flow_score ?? '—'}</p>
              </div>
              <div className="bg-gray-50 rounded-lg py-2">
                <p className="text-xs text-gray-500">公平评级</p>
                <p className="font-bold text-gray-900">{layout.fairness_grade ?? '—'}</p>
              </div>
            </div>

            {layout.fairness_report && (
              <div className="bg-indigo-50 rounded-lg p-3 text-sm text-indigo-800">
                <span className="font-semibold">公平性结论：</span>
                {layout.fairness_report}
              </div>
            )}
          </div>

          {/* Warnings */}
          {layout.warnings.length > 0 && (
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
              <h3 className="font-semibold text-yellow-900 mb-2">⚠️ 风险预警</h3>
              <ul className="space-y-1 text-sm text-yellow-800">
                {layout.warnings.map((warning: string, i: number) => (
                  <li key={i}>• {warning}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Optimization Suggestions */}
          {layout.optimization_suggestions.length > 0 && (
            <div className="bg-green-50 border border-green-200 rounded-lg p-4">
              <h3 className="font-semibold text-green-900 mb-2">💡 优化建议</h3>
              <ul className="space-y-1 text-sm text-green-800">
                {layout.optimization_suggestions.map((suggestion: string, i: number) => (
                  <li key={i}>• {suggestion}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex gap-4 flex-wrap">
            <button onClick={() => window.print()} className="btn-secondary flex-1">
              🖨️ 打印报告
            </button>
            <button
              onClick={() => {
                const dataStr = JSON.stringify(layout, null, 2)
                const dataUri =
                  'data:application/json;charset=utf-8,' + encodeURIComponent(dataStr)
                const linkElement = document.createElement('a')
                linkElement.setAttribute('href', dataUri)
                linkElement.setAttribute('download', 'smartfair-layout.json')
                linkElement.click()
              }}
              className="btn-secondary flex-1"
            >
              📥 导出布局
            </button>
            <button
              onClick={() => expoId && window.open(`/?expo=${expoId}`, '_blank')}
              disabled={!expoId}
              className="btn-primary flex-1 disabled:opacity-50 disabled:cursor-not-allowed"
              title={expoId ? '在新窗口打开虚拟游园' : '正在生成虚拟游园链接…'}
            >
              🎪 打开虚拟游园（新窗口）
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default LayoutGenerator
