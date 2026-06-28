import React, { useRef, useState } from 'react'
import { Annotation, Team } from '../App'
import AgentCollabPanel, { LogEntry } from './AgentCollabPanel'

interface LayoutGeneratorProps {
  annotations: Annotation[]
  teams: Team[]
  rules: string[]
  imageUrl: string | null
  onBack: () => void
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
  const [log, setLog] = useState<LogEntry[]>([])
  const [expoId, setExpoId] = useState<string | null>(null)
  const [flowScore, setFlowScore] = useState<number | undefined>(undefined)
  const [fairnessGrade, setFairnessGrade] = useState<string | undefined>(undefined)
  const [fairnessReport, setFairnessReport] = useState<string | undefined>(undefined)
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
        setFlowScore(event.layout.flow_score)
        setFairnessGrade(event.layout.fairness_grade)
        setFairnessReport(event.layout.fairness_report)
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
    setExpoId(null)
    setFlowScore(undefined)
    setFairnessGrade(undefined)
    setFairnessReport(undefined)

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
      const mockLayout: any = {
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
        image_height: 600,
        flow_score: 72,
        fairness_grade: 'B',
        fairness_report: '总体布局公平性良好。靠近入口的摊位曝光度较高，2 个偏远摊位已通过虚拟展置顶和推荐徽章进行补偿，可有效平衡各队伍参展体验。'
      }
      setLayout(mockLayout)
      setFlowScore(mockLayout.flow_score)
      setFairnessGrade(mockLayout.fairness_grade)
      setFairnessReport(mockLayout.fairness_report)
      saveHistory(mockLayout)
    } finally {
      setIsGenerating(false)
    }
  }

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-semibold">AI 生成分析</h2>
        <button
          onClick={onBack}
          disabled={isGenerating}
          className="btn-secondary text-sm disabled:opacity-50"
        >
          ← 返回上一步
        </button>
      </div>
      <p className="text-gray-600 mb-6">
        五个专家 Agent 将依次解析场地、规划布局、推演人流、仲裁公平性并输出综合决策。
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

      {/* ── 多智能体协作状态栏 ── */}
      {(isGenerating || log.length > 0 || layout) && (
        <AgentCollabPanel
          log={log}
          layout={layout}
          flowScore={flowScore}
          fairnessGrade={fairnessGrade}
          fairnessReport={fairnessReport}
        />
      )}

      {error && (
        <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 p-4 rounded-lg mb-6">
          ⚠️ {error}
        </div>
      )}

      {/* Results */}
      {layout && (
        <div className="space-y-6">
          {/* Visualization — hidden per product requirement */}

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
