import React, { useState, useCallback } from 'react'
import { useDropzone } from 'react-dropzone'
import * as XLSX from 'xlsx'
import { Team } from '../App'

interface TeamImporterProps {
  teams: Team[]
  onTeamsChange: (teams: Team[]) => void
  rules: string[]
  onRulesChange: (rules: string[]) => void
  votingRules: string[]
  onVotingRulesChange: (rules: string[]) => void
  onBack: () => void
  onComplete: () => void
}

const SAMPLE_RULES = [
  '餐饮区必须靠近水源',
  '抽奖区必须在出口附近',
  '每个摊位 2x2 米',
  '硬科技类摊位集中布置',
]

const SAMPLE_VOTING_RULES = [
  '每人每天限投 3 票',
  '偏远摊位曝光自动加权',
  '禁止给本队投票',
  '得票数实时公开',
]

type Field = 'name' | 'description' | 'category' | 'video'

// Keywords used to locate each column by header text (中英文兼容，支持合并写法如“团队名称/姓名”).
const FIELD_KEYWORDS: Record<Field, string[]> = {
  name: ['团队名称', '队伍名称', '队伍名', '团队', '队名', '名称', '姓名', 'team name', 'name'],
  description: ['产品描述', '产品介绍', '项目介绍', '产品', '简介', '描述', 'description', 'product'],
  category: ['参赛赛道', '赛道', '类别', '分类', '类型', 'category', 'type'],
  video: ['视频网址', '视频地址', '视频', 'video url', 'video'],
}

// Normalize a header/cell value for case-insensitive matching.
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase()

// Map a candidate header row (array of cells) to column indices for each field.
const mapHeaderRow = (row: any[]): Partial<Record<Field, number>> => {
  const map: Partial<Record<Field, number>> = {}
  ;(Object.keys(FIELD_KEYWORDS) as Field[]).forEach((field) => {
    for (let c = 0; c < row.length; c++) {
      const cell = norm(row[c])
      if (!cell) continue
      if (FIELD_KEYWORDS[field].some((kw) => cell.includes(norm(kw)))) {
        if (map[field] === undefined) map[field] = c
        break
      }
    }
  })
  return map
}

const TeamImporter: React.FC<TeamImporterProps> = ({
  teams,
  onTeamsChange,
  rules,
  onRulesChange,
  votingRules,
  onVotingRulesChange,
  onBack,
  onComplete
}) => {
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const rulesText = rules.join('\n')
  const setRulesText = (text: string) =>
    onRulesChange(text.split('\n').map((r) => r.trim()).filter(Boolean))
  const addSampleRule = (rule: string) => {
    if (!rules.includes(rule)) onRulesChange([...rules, rule])
  }

  const votingRulesText = votingRules.join('\n')
  const setVotingRulesText = (text: string) =>
    onVotingRulesChange(text.split('\n').map((r) => r.trim()).filter(Boolean))
  const addSampleVotingRule = (rule: string) => {
    if (!votingRules.includes(rule)) onVotingRulesChange([...votingRules, rule])
  }

  const processExcel = (file: File) => {
    setIsLoading(true)
    setError(null)

    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const data = e.target?.result
        const workbook = XLSX.read(data, { type: 'binary' })
        const sheetName = workbook.SheetNames[0]
        const worksheet = workbook.Sheets[sheetName]
        // Read as a raw grid (array of arrays) so we can skip merged title rows.
        const rows = XLSX.utils.sheet_to_json<any[]>(worksheet, {
          header: 1,
          blankrows: false
        })

        // Locate the real header row: the one mapping the most fields (name required).
        // This skips a merged title row like “参赛队伍信息记录表” in row 1.
        let headerIdx = -1
        let headerMap: Partial<Record<Field, number>> = {}
        let bestScore = 0
        const scanLimit = Math.min(rows.length, 15)
        for (let r = 0; r < scanLimit; r++) {
          const m = mapHeaderRow(rows[r] || [])
          const score = Object.keys(m).length
          if (m.name !== undefined && score >= 2 && score > bestScore) {
            bestScore = score
            headerIdx = r
            headerMap = m
          }
        }
        // Fallback: accept the first row that at least has a name column.
        if (headerIdx === -1) {
          for (let r = 0; r < scanLimit; r++) {
            const m = mapHeaderRow(rows[r] || [])
            if (m.name !== undefined) {
              headerIdx = r
              headerMap = m
              break
            }
          }
        }

        const parsedTeams: Team[] = []
        if (headerIdx !== -1) {
          for (let r = headerIdx + 1; r < rows.length; r++) {
            const row = rows[r] || []
            const get = (idx?: number) =>
              idx === undefined ? '' : String(row[idx] ?? '').trim()
            const name = get(headerMap.name)
            const description = get(headerMap.description)
            const category = get(headerMap.category) || 'general'
            const videoUrl = get(headerMap.video)

            // Skip blank rows.
            if (!name && !description) continue

            parsedTeams.push({
              name: name || `队伍 ${parsedTeams.length + 1}`,
              description,
              category,
              videoUrl: videoUrl || undefined
            })
          }
        }

        if (parsedTeams.length === 0) {
          setError(
            '未读取到任何队伍。请确认 Excel 中有一行表头（含“团队名称/队伍名/姓名”等列）及其下方的数据行。'
          )
        }
        onTeamsChange(parsedTeams)
        setIsLoading(false)
      } catch (err) {
        setError('Excel 解析失败，请检查文件格式。')
        setIsLoading(false)
      }
    }
    reader.readAsBinaryString(file)
  }

  const onDrop = useCallback((acceptedFiles: File[]) => {
    const file = acceptedFiles[0]
    if (file) {
      processExcel(file)
    }
  }, [])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
      'application/vnd.ms-excel': ['.xls']
    },
    maxFiles: 1
  })

  return (
    <div className="card">
      <h2 className="text-xl font-semibold mb-4">导入队伍</h2>
      <p className="text-gray-600 mb-6">
        从 Excel 文件一键导入参展队伍清单。
      </p>

      {/* Excel 上传 */}
      <div
        {...getRootProps()}
        className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors mb-6 ${
          isDragActive
            ? 'border-primary-500 bg-primary-50'
            : 'border-gray-300 hover:border-gray-400'
        }`}
      >
        <input {...getInputProps()} />

        <div className="mb-4">
          <svg className="mx-auto h-10 w-10 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        </div>

        {isDragActive ? (
          <p className="text-primary-600 font-medium">松开鼠标即可上传 Excel…</p>
        ) : (
          <>
            <p className="text-gray-600 mb-2">
              <span className="font-medium text-primary-600">点击上传 Excel</span> 或将文件拖拽到此处
            </p>
            <p className="text-sm text-gray-500">支持 .xlsx、.xls 文件</p>
          </>
        )}
      </div>

      {isLoading && (
        <div className="text-center py-4">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600 mx-auto"></div>
          <p className="text-gray-600 mt-2">正在解析…</p>
        </div>
      )}

      {error && (
        <div className="bg-red-50 text-red-700 p-4 rounded-lg mb-6">
          {error}
        </div>
      )}

      {/* 导入结果：只展示读取到的队伍数 */}
      {teams.length > 0 && (
        <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-6 flex items-center justify-between">
          <p className="text-green-800 font-medium">
            ✓ 已成功读取 <span className="text-xl font-bold">{teams.length}</span> 支队伍
          </p>
          <button
            onClick={() => onTeamsChange([])}
            className="text-red-600 text-sm hover:underline"
          >
            清空
          </button>
        </div>
      )}

      {/* Excel 模板说明 */}
      <div className="bg-gray-50 rounded-lg p-4 mb-6">
        <h4 className="font-medium mb-2">Excel 格式：</h4>
        <p className="text-sm text-gray-600 mb-2">Excel 文件建议包含以下列（列名兼容中英文）：</p>
        <ul className="text-sm text-gray-600 list-disc list-inside">
          <li>队伍名 / Team Name / Name</li>
          <li>产品介绍 / Description / Product</li>
          <li>类别 / Category / Type</li>
          <li>视频地址 / Video URL / Video（可选）</li>
        </ul>
      </div>

      {/* 业务规则 · 布局规则 */}
      <div className="mb-6">
        <h3 className="font-semibold mb-1">业务规则 · 布局规则</h3>
        <p className="text-sm text-gray-600 mb-3">
          每行一条规则，AI 会据此进行分区与布局推演（可选）。
        </p>
        <div className="flex flex-wrap gap-2 mb-3">
          {SAMPLE_RULES.map((rule) => (
            <button
              key={rule}
              type="button"
              onClick={() => addSampleRule(rule)}
              className="text-xs px-3 py-1 rounded-full border border-gray-200 text-gray-600 hover:border-primary-400 hover:text-primary-600 transition-colors"
            >
              + {rule}
            </button>
          ))}
        </div>
        <textarea
          value={rulesText}
          onChange={(e) => setRulesText(e.target.value)}
          rows={4}
          placeholder={'例如：\n餐饮区必须靠近水源\n抽奖区必须在出口附近'}
          className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
        />
        {rules.length > 0 && (
          <p className="text-xs text-gray-500 mt-1">已添加 {rules.length} 条布局规则</p>
        )}
      </div>

      {/* 业务规则 · 投票规则 */}
      <div className="mb-6">
        <h3 className="font-semibold mb-1">业务规则 · 投票规则</h3>
        <p className="text-sm text-gray-600 mb-3">
          每行一条规则，AI 会据此设计虚拟展的投票与曝光补偿策略（可选）。
        </p>
        <div className="flex flex-wrap gap-2 mb-3">
          {SAMPLE_VOTING_RULES.map((rule) => (
            <button
              key={rule}
              type="button"
              onClick={() => addSampleVotingRule(rule)}
              className="text-xs px-3 py-1 rounded-full border border-gray-200 text-gray-600 hover:border-primary-400 hover:text-primary-600 transition-colors"
            >
              + {rule}
            </button>
          ))}
        </div>
        <textarea
          value={votingRulesText}
          onChange={(e) => setVotingRulesText(e.target.value)}
          rows={4}
          placeholder={'例如：\n每人每天限投 3 票\n偏远摊位曝光自动加权'}
          className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
        />
        {votingRules.length > 0 && (
          <p className="text-xs text-gray-500 mt-1">已添加 {votingRules.length} 条投票规则</p>
        )}
      </div>

      {/* 操作按钮 */}
      <div className="flex justify-between gap-4">
        <button onClick={onBack} className="btn-secondary">
          ← 返回上一步
        </button>
        <button
          onClick={onComplete}
          disabled={teams.length === 0}
          className="btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
        >
          下一步：生成布局 →
        </button>
      </div>
    </div>
  )
}

export default TeamImporter
