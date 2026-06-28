import React, { useState } from 'react'
import { Team } from '../App'

interface BoothAssignment {
  booth_id: string
  team_name: string
  x: number
  y: number
  width: number
  height: number
  exposure_score: number
  needs_compensation?: boolean
  compensation_type?: string
  category?: string
  h5_priority?: boolean
  h5_badge?: string
  h5_feature_video?: boolean
}

interface VirtualExpoProps {
  assignments: BoothAssignment[]
  teams: Team[]
}

interface MergedBooth extends BoothAssignment {
  description: string
  videoUrl?: string
}

const CATEGORY_COLORS: Record<string, string> = {
  food: 'bg-orange-100 text-orange-700',
  tech: 'bg-blue-100 text-blue-700',
  retail: 'bg-pink-100 text-pink-700',
  art: 'bg-purple-100 text-purple-700',
  lottery: 'bg-yellow-100 text-yellow-700',
  general: 'bg-gray-100 text-gray-700',
}

function categoryStyle(cat: string | undefined): string {
  return CATEGORY_COLORS[cat?.toLowerCase() ?? ''] ?? CATEGORY_COLORS.general
}

const VirtualExpo: React.FC<VirtualExpoProps> = ({ assignments, teams }) => {
  const [selected, setSelected] = useState<MergedBooth | null>(null)
  const [filter, setFilter] = useState<string>('all')

  const teamMap = Object.fromEntries(teams.map((t) => [t.name, t]))

  // Merge assignment data with team profile data
  const merged: MergedBooth[] = assignments.map((a) => ({
    ...a,
    description: teamMap[a.team_name]?.description ?? '',
    videoUrl: teamMap[a.team_name]?.videoUrl,
    category: a.category ?? teamMap[a.team_name]?.category ?? 'general',
  }))

  // Compensated booths (low exposure / deep corners) appear first
  const sorted = [...merged].sort((a, b) => {
    const aTop = a.h5_priority || a.needs_compensation ? 1 : 0
    const bTop = b.h5_priority || b.needs_compensation ? 1 : 0
    if (bTop !== aTop) return bTop - aTop
    return a.exposure_score - b.exposure_score // lower exposure = higher up within non-priority
  })

  const categories = ['all', ...Array.from(new Set(merged.map((m) => m.category ?? 'general')))]
  const visible = filter === 'all' ? sorted : sorted.filter((b) => b.category === filter)

  const isPromoted = (b: MergedBooth) => b.h5_priority || b.needs_compensation

  return (
    <div className="min-h-screen bg-gradient-to-b from-indigo-50 to-white">
      {/* H5-style banner header */}
      <div className="bg-gradient-to-r from-indigo-600 to-violet-600 text-white px-4 pt-10 pb-8 text-center">
        <p className="text-xs font-semibold tracking-widest uppercase opacity-80 mb-1">SmartFair AI</p>
        <h1 className="text-2xl font-bold mb-2">虚拟游园展</h1>
        <p className="text-sm opacity-90">点击摊位卡片查看详情 · 偏远摊位已置顶推荐</p>
      </div>

      {/* Stats bar */}
      <div className="flex justify-around bg-white border-b py-3 text-center">
        <div>
          <p className="text-lg font-bold text-indigo-600">{merged.length}</p>
          <p className="text-xs text-gray-500">参展队伍</p>
        </div>
        <div>
          <p className="text-lg font-bold text-amber-500">{merged.filter(isPromoted).length}</p>
          <p className="text-xs text-gray-500">推荐置顶</p>
        </div>
        <div>
          <p className="text-lg font-bold text-green-600">{categories.length - 1}</p>
          <p className="text-xs text-gray-500">展区类别</p>
        </div>
      </div>

      {/* Category filter pills */}
      <div className="flex gap-2 px-4 py-3 overflow-x-auto">
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => setFilter(cat)}
            className={`flex-shrink-0 px-3 py-1 rounded-full text-xs font-medium transition-colors ${
              filter === cat
                ? 'bg-indigo-600 text-white'
                : 'bg-white border border-gray-200 text-gray-600 hover:border-indigo-300'
            }`}
          >
            {cat === 'all' ? '全部' : cat}
          </button>
        ))}
      </div>

      {/* Booth cards */}
      <div className="px-4 pb-8 space-y-3">
        {visible.map((booth) => (
          <button
            key={booth.booth_id}
            onClick={() => setSelected(booth)}
            className="w-full text-left bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden hover:shadow-md active:scale-[0.99] transition-all"
          >
            {/* Promoted banner stripe */}
            {isPromoted(booth) && (
              <div className="bg-gradient-to-r from-amber-400 to-orange-400 text-white text-xs font-bold px-4 py-1 flex items-center gap-1">
                <span>⭐</span>
                <span>推荐 · 偏远位置特别推介</span>
              </div>
            )}

            <div className="flex items-start gap-4 p-4">
              {/* Booth ID avatar */}
              <div
                className={`flex-shrink-0 w-12 h-12 rounded-xl flex items-center justify-center font-bold text-sm ${
                  isPromoted(booth) ? 'bg-amber-100 text-amber-700' : 'bg-indigo-100 text-indigo-700'
                }`}
              >
                {booth.booth_id}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-semibold text-gray-900 truncate">{booth.team_name}</h3>
                  {booth.h5_badge && (
                    <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                      {booth.h5_badge}
                    </span>
                  )}
                  <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${categoryStyle(booth.category)}`}>
                    {booth.category}
                  </span>
                </div>

                <p className="text-sm text-gray-500 mt-1 line-clamp-2">{booth.description || '暂无简介'}</p>

                <div className="flex items-center justify-between mt-2">
                  <span className="text-xs text-gray-400">位置 ({Math.round(booth.x)}, {Math.round(booth.y)})</span>
                  <div className="flex items-center gap-1">
                    {booth.videoUrl && (
                      <span className="text-xs text-indigo-500 font-medium">🎬 视频</span>
                    )}
                    <span className="text-xs text-gray-400">
                      曝光 {Math.round(booth.exposure_score * 100)}%
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </button>
        ))}

        {visible.length === 0 && (
          <p className="text-center text-gray-400 py-12">暂无该类别的展位</p>
        )}
      </div>

      {/* Detail modal */}
      {selected && (
        <div
          className="fixed inset-0 bg-black/60 z-50 flex items-end"
          onClick={() => setSelected(null)}
        >
          <div
            className="bg-white w-full rounded-t-3xl max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drag handle */}
            <div className="flex justify-center pt-3 pb-2">
              <div className="w-10 h-1 bg-gray-200 rounded-full" />
            </div>

            <div className="px-6 pb-8">
              {/* Header */}
              <div className="flex items-start justify-between mb-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-xl font-bold text-gray-900">{selected.team_name}</h2>
                    {selected.h5_badge && (
                      <span className="bg-red-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                        {selected.h5_badge}
                      </span>
                    )}
                  </div>
                  <span className={`inline-block mt-1 text-xs font-medium px-2 py-0.5 rounded-full ${categoryStyle(selected.category)}`}>
                    {selected.category}
                  </span>
                </div>
                <button
                  onClick={() => setSelected(null)}
                  className="text-gray-400 hover:text-gray-600 text-2xl leading-none"
                >
                  ×
                </button>
              </div>

              {/* Promoted notice */}
              {isPromoted(selected) && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 mb-4 text-sm text-amber-800">
                  <strong>⭐ 推荐置顶</strong> — 该摊位位于场地偏远区域，由 AI 公平仲裁员识别后特别推荐，请多关注！
                </div>
              )}

              {/* Description */}
              <div className="mb-5">
                <h4 className="text-sm font-semibold text-gray-700 mb-1">项目简介</h4>
                <p className="text-gray-600 leading-relaxed">{selected.description || '暂无简介'}</p>
              </div>

              {/* Video */}
              {selected.videoUrl && (
                <div className="mb-5">
                  <h4 className="text-sm font-semibold text-gray-700 mb-2">项目视频</h4>
                  <div className="rounded-xl overflow-hidden bg-black aspect-video">
                    <iframe
                      src={selected.videoUrl}
                      className="w-full h-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      title={selected.team_name}
                    />
                  </div>
                </div>
              )}

              {/* Stats */}
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-gray-50 rounded-xl p-3 text-center">
                  <p className="text-lg font-bold text-indigo-600">{selected.booth_id}</p>
                  <p className="text-xs text-gray-500">摊位编号</p>
                </div>
                <div className="bg-gray-50 rounded-xl p-3 text-center">
                  <p className="text-lg font-bold text-indigo-600">{Math.round(selected.exposure_score * 100)}%</p>
                  <p className="text-xs text-gray-500">曝光权重</p>
                </div>
                <div className="bg-gray-50 rounded-xl p-3 text-center">
                  <p className="text-lg font-bold text-indigo-600">
                    {Math.round(selected.x)},{Math.round(selected.y)}
                  </p>
                  <p className="text-xs text-gray-500">物理坐标</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default VirtualExpo
