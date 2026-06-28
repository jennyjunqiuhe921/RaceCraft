import { useEffect, useState } from 'react'
import VirtualExpo from './VirtualExpo'

interface HistoryRecord {
  id: string
  created_at_str: string
  title: string
  teams: any[]
  rules: string[]
  layout: any
  image_base64?: string
}

interface HistoryViewProps {
  onBack: () => void
}

const HistoryView: React.FC<HistoryViewProps> = ({ onBack }) => {
  const [records, setRecords] = useState<HistoryRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<HistoryRecord | null>(null)
  const [showExpo, setShowExpo] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/history')
      const data = await res.json()
      setRecords(data.records ?? [])
    } catch {
      setRecords([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    await fetch(`/api/history/${id}`, { method: 'DELETE' })
    if (selected?.id === id) setSelected(null)
    setRecords((prev) => prev.filter((r) => r.id !== id))
  }

  const handleClear = async () => {
    await fetch('/api/history', { method: 'DELETE' })
    setRecords([])
    setSelected(null)
  }

  // ---- 详情视图 ----
  if (selected) {
    const layout = selected.layout || {}
    const viewW = layout.image_width ?? 800
    const viewH = layout.image_height ?? 600
    return (
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-semibold">{selected.title}</h2>
          <button onClick={() => { setSelected(null); setShowExpo(false) }} className="btn-secondary text-sm">
            ← 返回列表
          </button>
        </div>
        <p className="text-sm text-gray-500 mb-6">生成于 {selected.created_at_str}</p>

        {showExpo ? (
          <div>
            <button onClick={() => setShowExpo(false)} className="btn-secondary text-sm mb-4">
              ← 返回方案详情
            </button>
            <div className="border rounded-lg overflow-hidden">
              <VirtualExpo assignments={layout.assignments ?? []} teams={selected.teams ?? []} />
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* 统计 */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-blue-50 p-4 rounded-lg text-center">
                <p className="text-2xl font-bold text-blue-600">{(layout.assignments ?? []).length}</p>
                <p className="text-sm text-gray-600">摊位</p>
              </div>
              <div className="bg-green-50 p-4 rounded-lg text-center">
                <p className="text-2xl font-bold text-green-600">{layout.total_area_used ?? 0}m²</p>
                <p className="text-sm text-gray-600">占用面积</p>
              </div>
              <div className="bg-yellow-50 p-4 rounded-lg text-center">
                <p className="text-2xl font-bold text-yellow-600">{(layout.warnings ?? []).length}</p>
                <p className="text-sm text-gray-600">风险预警</p>
              </div>
              <div className="bg-purple-50 p-4 rounded-lg text-center">
                <p className="text-2xl font-bold text-purple-600">{layout.fairness_grade ?? '—'}</p>
                <p className="text-sm text-gray-600">公平评级</p>
              </div>
            </div>

            {/* 布局可视化 */}
            {selected.image_base64 && (
              <div className="bg-gray-50 rounded-lg p-4">
                <h3 className="font-semibold mb-3">布局可视化</h3>
                <div className="relative border-2 border-gray-300 rounded-lg overflow-hidden bg-white">
                  <img src={selected.image_base64} alt="布局" className="w-full h-auto" />
                  <svg
                    className="absolute top-0 left-0 w-full h-full"
                    viewBox={`0 0 ${viewW} ${viewH}`}
                    preserveAspectRatio="xMidYMid meet"
                  >
                    {(layout.assignments ?? []).map((a: any, i: number) => (
                      <g key={i}>
                        <rect
                          x={a.x} y={a.y} width={a.width} height={a.height}
                          fill={a.needs_compensation ? 'rgba(245, 158, 11, 0.6)' : 'rgba(59, 130, 246, 0.6)'}
                          stroke={a.needs_compensation ? '#d97706' : '#2563eb'}
                          strokeWidth="2" rx="4"
                        />
                        <text
                          x={a.x + a.width / 2} y={a.y + a.height / 2}
                          textAnchor="middle" dominantBaseline="middle"
                          fill="white" fontSize="12" fontWeight="bold"
                        >
                          {a.booth_id}
                        </text>
                      </g>
                    ))}
                  </svg>
                </div>
              </div>
            )}

            {/* 公平性报告 */}
            {layout.fairness_report && (
              <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-4">
                <h3 className="font-semibold text-indigo-900 mb-2">⚖️ 公平性评估</h3>
                <p className="text-sm text-indigo-800">{layout.fairness_report}</p>
              </div>
            )}

            {/* 风险预警 */}
            {(layout.warnings ?? []).length > 0 && (
              <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                <h3 className="font-semibold text-yellow-900 mb-2">⚠️ 风险预警</h3>
                <ul className="space-y-1 text-sm text-yellow-800">
                  {layout.warnings.map((w: string, i: number) => <li key={i}>• {w}</li>)}
                </ul>
              </div>
            )}

            {/* 优化建议 */}
            {(layout.optimization_suggestions ?? []).length > 0 && (
              <div className="bg-green-50 border border-green-200 rounded-lg p-4">
                <h3 className="font-semibold text-green-900 mb-2">💡 优化建议</h3>
                <ul className="space-y-1 text-sm text-green-800">
                  {layout.optimization_suggestions.map((s: string, i: number) => <li key={i}>• {s}</li>)}
                </ul>
              </div>
            )}

            {/* 业务规则 */}
            {(selected.rules ?? []).length > 0 && (
              <div className="bg-gray-50 rounded-lg p-4">
                <h3 className="font-semibold mb-2">业务规则</h3>
                <ul className="space-y-1 text-sm text-gray-600">
                  {selected.rules.map((r, i) => <li key={i}>• {r}</li>)}
                </ul>
              </div>
            )}

            <button onClick={() => setShowExpo(true)} className="btn-primary w-full">
              🎪 查看该方案的虚拟游园
            </button>
          </div>
        )}
      </div>
    )
  }

  // ---- 列表视图 ----
  return (
    <div className="card">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-semibold">历史记录</h2>
        <div className="flex gap-2">
          {records.length > 0 && (
            <button onClick={handleClear} className="btn-secondary text-sm text-red-600">
              清空全部
            </button>
          )}
          <button onClick={onBack} className="btn-secondary text-sm">
            ← 返回工作台
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-12 text-gray-500">加载中…</div>
      ) : records.length === 0 ? (
        <div className="text-center py-12 text-gray-400">
          <p className="text-4xl mb-3">🗂️</p>
          <p>暂无历史记录</p>
          <p className="text-sm mt-1">完成一次布局生成后会自动存档到这里</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {records.map((r) => {
            const layout = r.layout || {}
            return (
              <button
                key={r.id}
                onClick={() => setSelected(r)}
                className="text-left bg-white rounded-xl border border-gray-100 shadow-sm hover:shadow-md transition-all overflow-hidden"
              >
                {r.image_base64 ? (
                  <img src={r.image_base64} alt="" className="w-full h-32 object-cover bg-gray-100" />
                ) : (
                  <div className="w-full h-32 bg-gray-100 flex items-center justify-center text-gray-300 text-3xl">🗺️</div>
                )}
                <div className="p-4">
                  <h3 className="font-semibold text-gray-900 truncate">{r.title}</h3>
                  <p className="text-xs text-gray-500 mt-1">{r.created_at_str}</p>
                  <div className="flex items-center gap-2 mt-2 flex-wrap">
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
                      {(layout.assignments ?? []).length} 摊位
                    </span>
                    {layout.fairness_grade && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">
                        公平评级 {layout.fairness_grade}
                      </span>
                    )}
                    {(layout.warnings ?? []).length > 0 && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-700">
                        {(layout.warnings ?? []).length} 预警
                      </span>
                    )}
                  </div>
                  <div
                    onClick={(e) => handleDelete(r.id, e)}
                    className="mt-3 text-xs text-red-500 hover:underline inline-block"
                  >
                    删除
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default HistoryView
